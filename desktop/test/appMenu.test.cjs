const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathInFolder, routeOf } = require('../dist/appMenuPaths.js');

test('a window is remembered by its page', () => {
  assert.equal(routeOf('app://laconic/projects/p1?session=s1'), '/projects/p1?session=s1');
  assert.equal(routeOf('https://example.com/projects'), '/');
  assert.equal(routeOf(''), '/');
});

test('only files inside the chat folder can be opened', () => {
  const at = (file) => pathInFolder('D:\\work\\shop', file, path.win32);
  assert.equal(at('D:\\work\\shop\\src\\a b.ts'), 'src/a b.ts');
  assert.equal(at('d:\\WORK\\shop\\..notes.txt'), '..notes.txt');
  assert.equal(at('D:\\work\\shop-old\\a.ts'), null);
  assert.equal(at('D:\\secret.txt'), null);
  assert.equal(at('C:\\secret.txt'), null);
  assert.equal(at('D:\\work\\shop'), null);
  assert.equal(pathInFolder('/home/me/shop', '/home/me/shop/x.ts', path.posix), 'x.ts');
});
