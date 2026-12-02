import {describe,it,expect} from 'vitest';
import {clampChatPosition,positionChatPanel} from '../src/features/chat/utils/chat-floating-position';

describe('Chat panel follows its dragged launcher',()=>{
  const launcher={width:96,height:44},panel={width:730,height:510},viewport={width:1920,height:1080};
  it('opens down from a launcher near the upper left',()=>{
    expect(positionChatPanel({x:100,y:100},launcher,panel,viewport)).toEqual({x:100,y:100});
  });
  it('opens up and aligns right when the launcher is near the lower right',()=>{
    expect(positionChatPanel({x:1800,y:1000},launcher,panel,viewport)).toEqual({x:1166,y:534});
  });
  it('keeps the panel visible at every edge and after expanding it',()=>{
    for(const anchor of [{x:8,y:8},{x:1816,y:8},{x:8,y:1028},{x:1816,y:1028},{x:900,y:500}])for(const size of [panel,{width:920,height:620}]){
      const p=positionChatPanel(anchor,launcher,size,viewport);
      expect(p.x).toBeGreaterThanOrEqual(8);expect(p.y).toBeGreaterThanOrEqual(8);
      expect(p.x+size.width).toBeLessThanOrEqual(viewport.width-8);expect(p.y+size.height).toBeLessThanOrEqual(viewport.height-8);
    }
  });
  it('clamps an old position after resize and keeps full-width mobile chat within the viewport',()=>{
    expect(positionChatPanel({x:1800,y:1000},launcher,{width:730,height:510},{width:800,height:600})).toEqual({x:62,y:82});
    const mobile=positionChatPanel({x:280,y:700},launcher,{width:390,height:704},{width:390,height:800});
    expect(mobile).toEqual({x:0,y:40});
  });
  it('keeps a dragged open panel at the chosen point until it reaches a screen edge', () => {
    expect(clampChatPosition({ x: 320, y: 160 }, panel, viewport)).toEqual({ x: 320, y: 160 });
    expect(clampChatPosition({ x: 1800, y: -40 }, panel, viewport)).toEqual({ x: 1182, y: 8 });
    expect(clampChatPosition({ x: 25, y: 780 }, { width: 390, height: 704 }, { width: 390, height: 800 }))
      .toEqual({ x: 0, y: 96 });
  });
});
