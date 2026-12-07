const {test}=require('node:test');
const assert=require('node:assert/strict');
const {keyboardKey}=require('./input');

test('keyboard input ignores events without a string key',()=>{
  for(const event of [undefined,null,{}, {key:undefined},{key:null},{key:42}]) {
    assert.equal(keyboardKey(event),null);
  }
});
test('movement keys normalize case and preserve arrows and named keys',()=>{
  for(const [key,expected]of [['W','w'],['E','e'],['ArrowUp','ArrowUp'],['Enter','Enter'],[' ',' '],['?','?']]) {
    assert.equal(keyboardKey({key}),expected);
  }
});
