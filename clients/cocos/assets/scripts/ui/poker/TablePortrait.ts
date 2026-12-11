import { ImageAsset, SpriteFrame, Texture2D } from 'cc';
import { request } from '../../net/TableClient';

const side = 96;
const pixels = side * side;
type PortraitReply = { rgb: string | null };

export async function readPortrait(agentId: string): Promise<SpriteFrame | null> {
  const {rgb} = await request<PortraitReply>('/table-portraits/'+encodeURIComponent(agentId));
  if (!rgb) return null;
  const bytes = atob(rgb);
  if (bytes.length !== pixels*3) throw Error('头像尺寸无效');
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d')!;
  const image=ctx.createImageData(side,side);
  for (let i=0;i<pixels;i++) {
    const x=i%side, y=Math.floor(i/side);
    for (let k=0;k<3;k++) image.data[4*i+k]=bytes.charCodeAt(3*i+k);
    image.data[4*i+3]=Math.min(x,side-1-x)+Math.min(y,side-1-y)<10 ? 0 : 255;
  }
  ctx.putImageData(image,0,0);
  const asset=new ImageAsset(canvas);
  const texture=new Texture2D();
  texture.image=asset;
  const frame=new SpriteFrame();
  frame.packable=false;
  frame.texture=texture;
  return frame;
}

export async function savePortrait(agentId:string, file:File|null) {
  let rgb:string|null=null;
  if (file) {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>5*1024*1024)
      throw Error('请选择 5 MB 以内的 PNG、JPEG 或 WebP 图片');
    const image=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=side;
    const ctx=canvas.getContext('2d')!;
    const crop=Math.min(image.width,image.height);
    ctx.fillStyle='#263c35';ctx.fillRect(0,0,side,side);
    ctx.drawImage(image,(image.width-crop)/2,(image.height-crop)/2,crop,crop,0,0,side,side);
    image.close();
    const bytes=ctx.getImageData(0,0,side,side).data;
    let binary='';
    for(let i=0;i<bytes.length;i+=4) binary+=String.fromCharCode(bytes[i],bytes[i+1],bytes[i+2]);
    rgb=btoa(binary);
  }
  await request('/player/table-portrait',{method:'PUT',body:JSON.stringify({agentId,rgb})});
}

