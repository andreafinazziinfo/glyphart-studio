import { describe, expect, it } from 'vitest';
import { splitHexColor } from '../components/inspector/ProjectTab';

describe('splitHexColor (TD-070: colour picker for #rgb / alpha colours)', () => {
  it('expands #rgb and #rgba and keeps the alpha suffix', () => {
    expect(splitHexColor('#fff')).toEqual({ rgb: '#ffffff', alpha: '' });
    expect(splitHexColor('#f008')).toEqual({ rgb: '#ff0000', alpha: '88' });
  });
  it('splits #rrggbbaa and passes #rrggbb through', () => {
    expect(splitHexColor('#12AB34cc')).toEqual({ rgb: '#12ab34', alpha: 'cc' });
    expect(splitHexColor('#112233')).toEqual({ rgb: '#112233', alpha: '' });
  });
  it('falls back to black for anything else', () => {
    expect(splitHexColor('red')).toEqual({ rgb: '#000000', alpha: '' });
  });
});
