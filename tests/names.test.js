import test from 'node:test';
import assert from 'node:assert/strict';
import { givenName, withShortNames } from '../lib/names.js';

test('givenName: 성을 뺀 이름, 외자·네 글자, 한글 아니면 그대로', () => {
  assert.equal(givenName('김하준'), '하준');
  assert.equal(givenName('공담'), '담');
  assert.equal(givenName('남궁민수'), '민수');
  assert.equal(givenName('관리자A'), '관리자A');
  assert.equal(givenName('Liseong'), 'Liseong');
  assert.equal(givenName(' 김 하늘 '), ' 김 하늘 ');
});

test('withShortNames: 이름이 겹치면 둘 다 전체 이름, 이름순 정렬', () => {
  const out = withShortNames([{ id: 1, name: '최도윤' }, { id: 2, name: '공담' }, { id: 3, name: '박도윤' }, { id: 4, name: '김가온' }]);
  assert.deepEqual(out, [
    { id: 4, name: '김가온', short: '가온' },
    { id: 2, name: '공담', short: '담' },
    { id: 3, name: '박도윤', short: '박도윤' },
    { id: 1, name: '최도윤', short: '최도윤' },
  ]);
});
