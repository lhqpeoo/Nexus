import type { CartLine,CartRow,CartSku,CartStore,CartTx } from '../src/modules/commerce/cart-types.js';
export class MemoryCartStore implements CartStore {
  carts=new Map<string,CartRow>(); lines=new Map<string,CartLine[]>(); events:string[]=[];
  skus=new Map<string,CartSku>([['1',{skuId:'1',productId:'1',name:'Camera',brand:'NEXUS',sellerName:'Seller',imageUrl:null,variantLabel:'Black',unitPrice:'9007199254740993.00',maxQuantity:10,active:true}]]);
  failEvent=false; private sequence=1; private queue:Promise<unknown>=Promise.resolve();
  async transaction<T>(work:(tx:CartTx)=>Promise<T>):Promise<T> {
    const run=this.queue.then(async()=>{
      const before=structuredClone({carts:this.carts,lines:this.lines,events:this.events});
      const tx:CartTx={
        lockUser:async()=>{},expirationDays:async()=>7,activeCart:async user=>this.carts.get(user)??null,
        create:async user=>{const row={cartId:String(this.sequence++),revision:'1',currency:'VND',expired:false};this.carts.set(user,row);this.lines.set(row.cartId,[]);return row;},
        expire:async id=>{for(const [user,row] of this.carts)if(row.cartId===id)this.carts.delete(user);},
        touch:async id=>{const row=[...this.carts.values()].find(row=>row.cartId===id)!;row.revision=String(Number(row.revision)+1);return row;},
        lines:async (_user,id)=>(this.lines.get(id)??[]).map(line=>({...line,...this.skus.get(line.skuId)})),
        sku:async id=>this.skus.get(id)??null,
        item:async (_user,id,item)=>this.lines.get(id)?.find(line=>line.cartItemId===item)??null,
        upsert:async(id,skuId,quantity)=>{const rows=this.lines.get(id)!;const existing=rows.find(line=>line.skuId===skuId);if(existing)existing.quantity=quantity;else rows.push({...this.skus.get(skuId)!,quantity,cartItemId:String(this.sequence++)});},
        remove:async(id,item)=>{this.lines.set(id,this.lines.get(id)!.filter(line=>line.cartItemId!==item));},
        event:async(_user,_id,event)=>{if(this.failEvent)throw new Error('SQL secret');this.events.push(event);},
      };
      try{return await work(tx);}catch(error){Object.assign(this,before);throw error;}
    });
    this.queue=run.catch(()=>undefined);return run;
  }
}
