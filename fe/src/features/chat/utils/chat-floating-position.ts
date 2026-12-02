interface Point {x:number;y:number}
interface Size {width:number;height:number}

export function clampChatPosition({ x, y }: Point, size: Size, viewport: Size, gap = viewport.width < 640 ? 0 : 8): Point {
  return {
    x: Math.max(gap, Math.min(x, viewport.width - size.width - gap)),
    y: Math.max(gap, Math.min(y, viewport.height - size.height - gap)),
  };
}

export function positionChatPanel(anchor:Point,launcher:Size,panel:Size,viewport:Size):Point {
  const x=anchor.x+launcher.width/2<viewport.width/2?anchor.x:anchor.x+launcher.width-panel.width;
  const y=anchor.y+launcher.height/2<viewport.height/2?anchor.y:anchor.y+launcher.height-panel.height;
  return clampChatPosition({x,y},panel,viewport);
}
