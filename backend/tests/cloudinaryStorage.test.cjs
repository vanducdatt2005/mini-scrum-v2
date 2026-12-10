const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { createCloudinaryDriver } = require('../src/storage/cloudinaryStorageDriver');
const { getStorageDriver } = require('../src/storage');

test('Cloudinary Driver Unit (mock SDK): image, video, raw public_id & signed URL options', async () => {
  const calls = { upload: [], url: [], destroy: [] };

  const mockSdk = {
    uploader: {
      upload_stream(options, cb) {
        calls.upload.push(options);
        const chunks = [];
        return new Writable({
          write(chunk, _enc, next) {
            chunks.push(chunk);
            next();
          },
          final(done) {
            const extMatch = options.resource_type === 'image' ? 'jpg' : options.resource_type === 'video' ? 'mp4' : undefined;
            cb(null, {
              public_id: options.public_id,
              resource_type: options.resource_type,
              type: 'authenticated',
              version: 1733812345,
              format: extMatch,
              bytes: Buffer.concat(chunks).length
            });
            done();
          }
        });
      },
      async destroy(publicId, options) {
        calls.destroy.push({ publicId, options });
        return { result: 'ok' };
      }
    },
    url(publicId, options) {
      calls.url.push({ publicId, options });
      const fmt = options.format ? `.${options.format}` : '';
      return `https://res.cloudinary.com/demo/${options.resource_type}/${options.type}/s--sig--/v${options.version}/${publicId}${fmt}`;
    }
  };

  const driver = createCloudinaryDriver({ sdk: mockSdk, ttlSeconds: 180 });
  assert.equal(driver.name, 'cloudinary');

  // 1. IMAGE: public_id KHÔNG kèm đuôi, có version & format khi getUrl
  const savedImg = await driver.save({
    originalname: '../../anh-xanh.jpg',
    mimetype: 'image/jpeg',
    buffer: Buffer.from('jpg-bytes')
  });
  assert.ok(savedImg.publicId.startsWith('mini-scrum/attachments/'));
  assert.equal(savedImg.publicId.endsWith('.jpg'), false);
  assert.equal(savedImg.publicId.includes('..'), false);
  assert.equal(savedImg.resourceType, 'image');
  assert.equal(savedImg.storageType, 'authenticated');
  assert.equal(savedImg.version, '1733812345');
  assert.equal(savedImg.format, 'jpg');
  assert.equal(savedImg.url, null);

  const imgUrl = driver.getUrl(savedImg);
  assert.ok(imgUrl.endsWith('.jpg'));
  assert.equal(calls.url[0].options.resource_type, 'image');
  assert.equal(calls.url[0].options.type, 'authenticated');
  assert.equal(calls.url[0].options.sign_url, true);
  assert.equal(calls.url[0].options.secure, true);
  assert.equal(calls.url[0].options.version, '1733812345');
  assert.equal(calls.url[0].options.format, 'jpg');

  // 2. VIDEO: public_id KHÔNG kèm đuôi, có version & format khi getUrl
  const savedVid = await driver.save({
    originalname: 'demo-clip.mp4',
    mimetype: 'video/mp4',
    buffer: Buffer.from('mp4-bytes')
  });
  assert.equal(savedVid.publicId.endsWith('.mp4'), false);
  assert.equal(savedVid.resourceType, 'video');
  assert.equal(savedVid.format, 'mp4');

  const vidUrl = driver.getUrl(savedVid);
  assert.ok(vidUrl.endsWith('.mp4'));
  assert.equal(calls.url[1].options.resource_type, 'video');
  assert.equal(calls.url[1].options.format, 'mp4');

  // 3. RAW (pdf/docx/xlsx/zip/txt): giữ đuôi trong public_id, KHÔNG truyền format vào cloudinary.url
  const savedRaw = await driver.save({
    originalname: 'tai-lieu.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from('pdf-bytes')
  });
  assert.equal(savedRaw.publicId.endsWith('.pdf'), true);
  assert.equal(savedRaw.resourceType, 'raw');

  const rawUrl = driver.getUrl(savedRaw);
  assert.ok(rawUrl.endsWith('.pdf'));
  assert.equal(calls.url[2].options.resource_type, 'raw');
  assert.equal(calls.url[2].options.format, undefined);
  assert.equal(calls.url[2].options.version, '1733812345');

  // 4. remove() -> xóa theo public_id
  const removed = await driver.remove(savedImg);
  assert.equal(removed, true);
  assert.equal(calls.destroy[0].publicId, savedImg.publicId);
  assert.equal(calls.destroy[0].options.type, 'authenticated');
  assert.equal(calls.destroy[0].options.resource_type, 'image');
});

test('Cloudinary Driver Upload Error -> statusCode 502', async () => {
  const failingSdk = {
    uploader: {
      upload_stream(_options, cb) {
        return new Writable({
          write(_chunk, _enc, next) { next(); },
          final(done) {
            cb(new Error('Cloudinary upstream error'));
            done();
          }
        });
      }
    }
  };

  const driver = createCloudinaryDriver({ sdk: failingSdk });
  await assert.rejects(
    () => driver.save({ originalname: 'test.png', mimetype: 'image/png', buffer: Buffer.from('x') }),
    (err) => err.statusCode === 502 && err.code === 'STORAGE_UPLOAD_FAILED'
  );
});

test('Cloudinary Driver Official SDK URL Signing (image, video, raw - không gọi mạng)', () => {
  const prevUrl = process.env.CLOUDINARY_URL;
  process.env.CLOUDINARY_URL = 'cloudinary://123456789:testsecretkey@democloud';

  try {
    const driver = getStorageDriver('cloudinary');

    const imgSigned = driver.getUrl({
      publicId: 'mini-scrum/attachments/1700000000-abc-xanh',
      resourceType: 'image',
      storageType: 'authenticated',
      version: '1733812345',
      format: 'jpg'
    });
    assert.ok(imgSigned.startsWith('https://res.cloudinary.com/democloud/image/authenticated/s--'));
    assert.ok(imgSigned.includes('/v1733812345/mini-scrum/attachments/1700000000-abc-xanh.jpg'));

    const vidSigned = driver.getUrl({
      publicId: 'mini-scrum/attachments/1700000000-def-clip',
      resourceType: 'video',
      storageType: 'authenticated',
      version: '1733812345',
      format: 'mp4'
    });
    assert.ok(vidSigned.startsWith('https://res.cloudinary.com/democloud/video/authenticated/s--'));
    assert.ok(vidSigned.includes('/v1733812345/mini-scrum/attachments/1700000000-def-clip.mp4'));

    const rawSigned = driver.getUrl({
      publicId: 'mini-scrum/attachments/1700000000-ghi-doc.pdf',
      resourceType: 'raw',
      storageType: 'authenticated',
      version: '1733812345'
    });
    assert.ok(rawSigned.startsWith('https://res.cloudinary.com/democloud/raw/authenticated/s--'));
    assert.ok(rawSigned.includes('/v1733812345/mini-scrum/attachments/1700000000-ghi-doc.pdf'));
  } finally {
    if (prevUrl === undefined) {
      delete process.env.CLOUDINARY_URL;
    } else {
      process.env.CLOUDINARY_URL = prevUrl;
    }
  }
});
