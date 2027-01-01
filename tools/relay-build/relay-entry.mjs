import { schnorr } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
const enc=new TextEncoder();
const hash=(v)=>bytesToHex(sha256(enc.encode(JSON.stringify(v))));
function identity(){
 const key=schnorr.utils.randomPrivateKey();
 return {key,pub:bytesToHex(schnorr.getPublicKey(key))};
}
function sign(id,tag,content){
 const created_at=Math.floor(Date.now()/1000),kind=20001,tags=[['t',tag]];
 const eventId=hash([0,id.pub,created_at,kind,tags,content]);
 return {id:eventId,pubkey:id.pub,created_at,kind,tags,content,sig:bytesToHex(schnorr.sign(eventId,id.key))};
}
function verify(e){
 try{
  if(!e||e.kind!==20001||!Number.isSafeInteger(e.created_at)||Math.abs(Date.now()/1000-e.created_at)>90||
   typeof e.content!=='string'||e.content.length>60000||!Array.isArray(e.tags)||e.tags.length!==1||
   e.tags[0]?.[0]!=='t'||typeof e.tags[0]?.[1]!=='string'||e.tags[0][1].length>200||
   !/^[0-9a-f]{64}$/.test(e.id)||!/^[0-9a-f]{64}$/.test(e.pubkey)||!/^[0-9a-f]{128}$/.test(e.sig))return false;
  return hash([0,e.pubkey,e.created_at,e.kind,e.tags,e.content])===e.id&&schnorr.verify(hexToBytes(e.sig),hexToBytes(e.id),hexToBytes(e.pubkey));
 }catch{return false}
}
globalThis.PictNostrCrypto={identity,sign,verify};
