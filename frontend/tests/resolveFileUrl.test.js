import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFileUrl } from '../src/utils/fileUrl.js';

test('resolveFileUrl ghép đường dẫn tương đối /uploads/x.jpg với VITE_API_URL', () => {
  assert.equal(
    resolveFileUrl('/uploads/x.jpg', 'https://api.example.com/api'),
    'https://api.example.com/uploads/x.jpg'
  );
  assert.equal(
    resolveFileUrl('uploads/x.jpg', 'http://localhost:5000/api/'),
    'http://localhost:5000/uploads/x.jpg'
  );
});

test('resolveFileUrl giữ nguyên URL http(s), data: và blob: đầy đủ', () => {
  assert.equal(
    resolveFileUrl('https://res.cloudinary.com/demo/image/upload/a.jpg', 'https://api.example.com/api'),
    'https://res.cloudinary.com/demo/image/upload/a.jpg'
  );
  assert.equal(
    resolveFileUrl('http://cdn.example.com/a.png', 'https://api.example.com/api'),
    'http://cdn.example.com/a.png'
  );
  assert.equal(
    resolveFileUrl('data:image/png;base64,AAA', 'https://api.example.com/api'),
    'data:image/png;base64,AAA'
  );
  assert.equal(
    resolveFileUrl('blob:http://localhost:5173/123', 'https://api.example.com/api'),
    'blob:http://localhost:5173/123'
  );
});

test('resolveFileUrl trả rỗng khi đầu vào rỗng', () => {
  assert.equal(resolveFileUrl('', 'https://api.example.com/api'), '');
  assert.equal(resolveFileUrl(null, 'https://api.example.com/api'), '');
  assert.equal(resolveFileUrl(undefined, 'https://api.example.com/api'), '');
});

