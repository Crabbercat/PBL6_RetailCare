import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown } from './AssistantPage';

const render = (text: string, imageHosts: string[] = []) => renderToStaticMarkup(<SafeMarkdown text={text} imageHosts={imageHosts} />);

describe('answers as markdown (ADR-032)', () => {
  it('renders GFM tables inside a scrolling wrapper', () => {
    const html = render('| Phiếu | Trạng thái |\n|---|---|\n| 7006 | Chờ khách hàng xác nhận |');
    expect(html).toContain('<div class="ra-table"><table>');
    expect(html).toContain('<td>Chờ khách hàng xác nhận</td>');
  });

  it('draws a valid chart block and shows an invalid one as code', () => {
    const chart = '```chart\n{"type":"bar","labels":["7006","7007"],"series":[{"name":"Chi phí","values":[1500000,800000]}]}\n```';
    expect(render(chart)).toContain('<svg');
    const broken = render('```chart\n{"type":"pie"}\n```');
    expect(broken).toContain('<pre>');
    expect(broken).not.toContain('<svg');
  });

  it('loads images only from the configured hosts, over https', () => {
    expect(render('![Máy](https://cdn.retailcare.vn/a.png)', ['cdn.retailcare.vn'])).toContain('<img src="https://cdn.retailcare.vn/a.png"');
    for (const html of [render('![Máy](https://evil.example/a.png)', ['cdn.retailcare.vn']), render('![Máy](http://cdn.retailcare.vn/a.png)', ['cdn.retailcare.vn'])]) {
      expect(html).not.toContain('<img');
      expect(html).toContain('Máy');
    }
  });

  it('keeps raw HTML out and only internal links clickable', () => {
    const html = render('<b>đậm</b> [trong](/repair/7006) [ngoài](https://evil.example)');
    expect(html).not.toContain('<b>');
    expect(html).toContain('href="/repair/7006"');
    expect(html).not.toContain('evil.example');
  });
});
