import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

import BrandLogo, { BrandMark } from '../components/ui/BrandLogo';
import {
  Button,
  Input,
  Textarea,
  Card,
  CardHeader,
  CardContent,
  CardFooter,
  Badge,
  Modal,
} from '../components/ui';

const FRONTEND_ROOT = path.resolve(import.meta.dirname, '../..');

describe('Bộ nhận diện thương hiệu (Logo SVG & Favicon)', () => {
  it('render BrandLogo variant="full" kèm SVG mark và wordmark Mini Scrum', () => {
    const html = renderToStaticMarkup(<BrandLogo variant="full" size="md" subtitle="Workspace" />);
    expect(html).toContain('<svg');
    expect(html).toContain('Mini Scrum');
    expect(html).toContain('Workspace');
  });

  it('render BrandLogo variant="icon" chỉ có SVG vector, không render chữ Mini Scrum', () => {
    const html = renderToStaticMarkup(<BrandLogo variant="icon" size="sm" />);
    expect(html).toContain('<svg');
    expect(html).not.toContain('Mini Scrum');
  });

  it('BrandMark áp dụng đúng kích thước width/height theo prop size', () => {
    const html = renderToStaticMarkup(<BrandMark size={42} />);
    expect(html).toContain('width="42"');
    expect(html).toContain('height="42"');
  });

  it('favicon.svg tồn tại và dùng biểu tượng Mini Scrum (#2563EB), không dùng Vite default (#863bff)', () => {
    const favicon = fs.readFileSync(path.join(FRONTEND_ROOT, 'public/favicon.svg'), 'utf8');
    expect(favicon).toContain('<svg');
    expect(favicon).toContain('#2563EB');
    expect(favicon).not.toContain('#863bff');
  });

  it('index.html cấu hình favicon.svg, theme-color, JetBrains Mono và viewport chuẩn Mobile', () => {
    const html = fs.readFileSync(path.join(FRONTEND_ROOT, 'index.html'), 'utf8');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('name="theme-color" content="#2563eb"');
    expect(html).toContain('JetBrains+Mono');
    expect(html).toContain('width=device-width, initial-scale=1, maximum-scale=5');
    expect(html).toContain('Mini Scrum');
  });
});

describe('Design Tokens & Dark Mode Elevation (index.css)', () => {
  const css = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/index.css'), 'utf8');

  it('định nghĩa đầy đủ dải màu brand-primary (50 -> 900) và semantic tokens', () => {
    expect(css).toContain('--color-brand-50:');
    expect(css).toContain('--color-brand-600: #2563eb;');
    expect(css).toContain('--color-brand-900:');
    expect(css).toContain('--color-success:');
    expect(css).toContain('--color-warning:');
    expect(css).toContain('--color-danger:');
    expect(css).toContain('--color-info:');
  });

  it('cấu hình phân tầng nền Dark Mode (Canvas #0f1115 -> Card #161b24 -> Nested #1e2532, viền #2d3748)', () => {
    expect(css).toContain('--color-background: #0f1115;');
    expect(css).toContain('--color-surface-container-lowest: #161b24;');
    expect(css).toContain('--color-surface-container-low: #1e2532;');
    expect(css).toContain('--color-outline-variant: #2d3748;');
    expect(css).toContain('--color-on-surface-variant: #94a3b8;');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain('scrollbar-color: #2d3748 transparent;');
  });

  it('giữ quy tắc chống tràn ngang và cỡ chữ 16px chống auto-zoom trên iOS mobile', () => {
    expect(css).toContain('overflow-x: clip;');
    expect(css).toContain('font-size: 16px !important;');
  });
});

describe('Core UI Kit Components (Button, Input, Textarea, Card, Badge, Modal)', () => {
  it('Button hỗ trợ variant, disabled và trạng thái isLoading (spinner + disabled)', () => {
    const html = renderToStaticMarkup(
      <Button variant="danger" isLoading>
        Đang xóa
      </Button>
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain('animate-spin');
    expect(html).toContain('Đang xóa');
  });

  it('Input và Textarea hiển thị label và thông báo lỗi validation', () => {
    const inputHtml = renderToStaticMarkup(
      <Input id="email" label="Email" error="Email không hợp lệ" />
    );
    const textareaHtml = renderToStaticMarkup(
      <Textarea id="desc" label="Mô tả" hint="Tối đa 500 ký tự" />
    );
    expect(inputHtml).toContain('Email');
    expect(inputHtml).toContain('Email không hợp lệ');
    expect(textareaHtml).toContain('Mô tả');
    expect(textareaHtml).toContain('Tối đa 500 ký tự');
  });

  it('Card compound components (CardHeader, CardContent, CardFooter) & Badge render đúng class chuẩn', () => {
    const html = renderToStaticMarkup(
      <Card padding="p-0">
        <CardHeader>Tiêu đề</CardHeader>
        <CardContent>
          <Badge variant="success">Done</Badge>
          <Badge variant="warning">In Progress</Badge>
          <Badge variant="danger">Blocked</Badge>
        </CardContent>
        <CardFooter>Footer</CardFooter>
      </Card>
    );
    expect(html).toContain('Tiêu đề');
    expect(html).toContain('Done');
    expect(html).toContain('In Progress');
    expect(html).toContain('Blocked');
    expect(html).toContain('Footer');
  });

  it('Modal ẩn khi isOpen=false và render role="dialog" + title + footer khi isOpen=true', () => {
    const closedHtml = renderToStaticMarkup(<Modal isOpen={false} title="Ẩn">Nội dung</Modal>);
    const openHtml = renderToStaticMarkup(
      <Modal isOpen title="Xác nhận" footer={<Button>Lưu</Button>}>
        Nội dung hộp thoại
      </Modal>
    );
    expect(closedHtml).toBe('');
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('Xác nhận');
    expect(openHtml).toContain('Nội dung hộp thoại');
    expect(openHtml).toContain('Lưu');
  });
});
