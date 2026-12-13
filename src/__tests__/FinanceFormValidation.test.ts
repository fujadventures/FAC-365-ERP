import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import initSqlJs,{type Database} from 'sql.js';
import {NextRequest} from 'next/server';
import {POST as invoice} from '@/app/api/ar/invoices/route';
import {POST as receipt} from '@/app/api/ar/receipts/route';
import {POST as asset} from '@/app/api/fixed-assets/route';
const state=vi.hoisted(()=>({db:null as Database|null}));
vi.mock('@/lib/db',async load=>({...await load<typeof import('@/lib/db')>(),getDb:async()=>state.db,saveDb:vi.fn()}));
vi.mock('@/lib/auth',()=>{const auth=async()=>({username:'test',user:{username:'test',role:'Super Admin',dept:'Finance'}});return {authenticate:auth,authenticateCsrf:auth}});
const req=(body:object)=>new NextRequest('http://localhost/api/test',{method:'POST',body:JSON.stringify(body)});
beforeEach(async()=>{const SQL=await initSqlJs();state.db=new SQL.Database();state.db.run(`
CREATE TABLE customers(id TEXT PRIMARY KEY); INSERT INTO customers VALUES('C1');
CREATE TABLE customer_invoices(id TEXT PRIMARY KEY, invoiceNo TEXT, customerId TEXT, subtotal REAL, vatAmount REAL, totalAmount REAL);
CREATE TABLE invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL,vatAmount REAL,totalAmount REAL);
CREATE TABLE receipts(id TEXT PRIMARY KEY,customerId TEXT,amount REAL);
CREATE TABLE fixed_assets(id TEXT PRIMARY KEY,assetNo TEXT,name TEXT,purchaseCost REAL);
`);});
afterEach(()=>state.db?.close());
it('preserves zero VAT in the stored invoice',async()=>{
 const response=await invoice(req({customerId:'C1',lines:[{description:'Test item',quantity:2,unitPrice:100,vatRate:0}]}));
 expect(response.status).toBe(201);
 const row=state.db!.exec('SELECT subtotal,vatAmount,totalAmount FROM customer_invoices')[0].values[0];
 expect(row).toEqual([200,0,200]);
 expect(state.db!.exec('SELECT vatRate FROM invoice_lines')[0].values[0][0]).toBe(0);
});
it.each([0,-10,'wrong'])('rejects invalid receipt amount %s',async amount=>{
 expect((await receipt(req({customerId:'C1',amount}))).status).toBe(400);
 expect(state.db!.exec('SELECT COUNT(*) FROM receipts')[0].values[0][0]).toBe(0);
});
it('rejects a receipt for a missing customer',async()=>{
 expect((await receipt(req({customerId:'missing',amount:10}))).status).toBe(404);
});
it.each([{quantity:0,unitPrice:10,vatRate:5},{quantity:1,unitPrice:-10,vatRate:5},{quantity:1,unitPrice:10,vatRate:101}])('rejects invalid invoice lines',async line=>{
 expect((await invoice(req({customerId:'C1',lines:[{description:'Test',...line}]}))).status).toBe(400);
});
it.each([{purchaseCost:-1,salvageValue:0,usefulLife:5},{purchaseCost:100,salvageValue:101,usefulLife:5},{purchaseCost:100,salvageValue:0,usefulLife:0}])('rejects invalid asset values',async data=>{
 expect((await asset(req({name:'Test',...data}))).status).toBe(400);
 expect(state.db!.exec('SELECT COUNT(*) FROM fixed_assets')[0].values[0][0]).toBe(0);
});
