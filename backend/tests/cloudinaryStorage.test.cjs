const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { createCloudinaryDriver } = require('../src/storage/cloudinaryStorageDriver');
const { getStorageDriver } = require('../src/storage');

test('Cloudinary Driver Unit (mock SDK): save authenticated, getUrl signed TTL, remove by public_id', async () => {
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
            cb(null, {
              public_id: options.public_id,
              resource_type: options.resource_type,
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
      return `https://res.cloudinary.com/demo/${options.resource_type}/authenticated/s--sig--/v1/${publicId}?expires_at=${options.expires_at}`;
    }
  };

  const driver = createCloudinaryDriver({ sdk: mockSdk, ttlSeconds: 180 });
  assert.equal(driver.name, 'cloudinary');

  // 1. save() ảnh -> authenticated, resource_type=image, url=null (không lưu URL cố định)
  const savedImg = await driver.save({
    originalname: '../../anh-test.png',
    mimetype: 'image/png',
    buffer: Buffer.from('png-bytes')
  });
  assert.ok(savedImg.publicId.startsWith('mini-scrum/attachments/'));
  assert.equal(savedImg.publicId.includes('..'), false);
  assert.equal(savedImg.resourceType, 'image');
  assert.equal(savedImg.url, null);
  assert.equal(calls.upload[0].type, 'authenticated');
  assert.equal(calls.upload[0].resource_type, 'image');

  // 2. save() docx -> resource_type=raw, authenticated
  const savedDoc = await driver.save({
    originalname: 'spec.docx',
    mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from('docx-bytes')
  });
  assert.equal(savedDoc.resourceType, 'raw');
  assert.equal(calls.upload[1].type, 'authenticated');
  assert.equal(calls.upload[1].resource_type, 'raw');

  // 3. getUrl() -> link ký tạm thời có expires_at ngắn
  const beforeSec = Math.floor(Date.now() / 1000);
  const signedUrl = driver.getUrl({ publicId: savedImg.publicId, resourceType: savedImg.resourceType });
  assert.ok(signedUrl.startsWith('https://'));
  assert.equal(calls.url[0].options.type, 'authenticated');
  assert.equal(calls.url[0].options.sign_url, true);
  assert.equal(calls.url[0].options.secure, true);
  assert.ok(calls.url[0].options.expires_at >= beforeSec + 175 && calls.url[0].options.expires_at <= beforeSec + 185);

  // 4. remove() -> xóa theo public_id
  const removed = await driver.remove({ publicId: savedImg.publicId, resourceType: savedImg.resourceType });
  assert.equal(removed, true);
  assert.equal(calls.destroy[0].publicId, savedImg.publicId);
  assert.equal(calls.destroy[0].options.type, 'authenticated');
  assert.equal(calls.destroy[0].options.resource_type, 'image');
});

test('Cloudinary Driver Registry & Official SDK Signing (không gọi mạng)', () => {
  const prevUrl = process.env.CLOUDINARY_URL;
  process.env.CLOUDINARY_URL = 'cloudinary://123456789:testsecretkey@democloud';

  try {
    const driver = getStorageDriver('cloudinary');
    assert.equal(driver.name, 'cloudinary');

    const signed = driver.getUrl({
      publicId: 'mini-scrum/attachments/1700000000-abc-doc.pdf',
      resourceType: 'raw'
    });
    assert.ok(signed.startsWith('https://res.cloudinary.com/democloud/raw/authenticated/s--'));
  } finally {
    if (prevUrl === undefined) {
      delete process.env.CLOUDINARY_URL;
    } else {
      process.env.CLOUDINARY_URL = prevUrl;
    }
  }
});

