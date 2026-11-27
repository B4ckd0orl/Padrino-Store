import assert from 'node:assert/strict';
import test from 'node:test';

import {explainError} from './errors.js';

// The engine words the page hiding a file as a browser check; the row has to say what the link really
// is, named before that wording matches (issue #1).
test('a link that answered with a page is named for what it is', () => {
  const {title, action} = explainError('This link opens a web page, not the file. Choose another source.');
  assert.equal(title, 'errors.linkIsPage');
  assert.equal(action, 'errors.action.otherSource');
});

test('the engine\'s own wording of the same page still reads as a browser check', () => {
  const {title} = explainError('provider returned a web page; browser verification required');
  assert.equal(title, 'errors.needsBrowser');
});
