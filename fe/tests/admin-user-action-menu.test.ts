import {describe,it,expect} from 'vitest';
import {userMenuPosition} from '../src/components/shared/AdminUserActionMenu';

describe('User action menu stays outside table scrolling and within the viewport',()=>{
  const menu={width:208,height:190},viewport={width:1000,height:800};
  it('opens below a button with enough room',()=>{
    expect(userMenuPosition({right:980,top:100,bottom:132},menu,viewport)).toEqual({left:772,top:138});
  });
  it('opens above any row near the bottom, independently of its row index',()=>{
    expect(userMenuPosition({right:980,top:730,bottom:762},menu,viewport)).toEqual({left:772,top:534});
  });
  it('keeps left/right edges within the viewport',()=>{
    expect(userMenuPosition({right:100,top:100,bottom:132},menu,viewport).left).toBe(8);
    expect(userMenuPosition({right:1200,top:100,bottom:132},menu,viewport).left).toBe(784);
  });
  it('clamps a menu when neither side has enough vertical space',()=>{
    expect(userMenuPosition({right:250,top:100,bottom:132},{width:208,height:220},{width:320,height:240})).toEqual({left:42,top:8});
  });
});
