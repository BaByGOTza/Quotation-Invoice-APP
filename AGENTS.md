# กฎสำหรับการพัฒนา

## ตรวจสอบก่อนส่งงาน
- ตรวจโค้ดที่แก้ไขทุกครั้ง (เช่น `node --check`) และรันเทสต์ที่เกี่ยวข้องก่อนรายงานว่าเสร็จ
- ถ้าเทสต์หรือการตรวจไม่ผ่าน ต้องแจ้งผู้ใช้ ห้ามรายงานว่าเสร็จ

## ก่อน build installer
- **ต้องถามผู้ใช้ก่อนทุกครั้ง** ก่อนรัน build
- **ต้องอัปเดตเลขเวอร์ชันใหม่ก่อน build** ใน `desktop-app/package.json` และ `desktop-app/package-lock.json` (ทั้งสองจุด)
- ห้ามใช้เลขเวอร์ชันเดิมซ้ำกับที่เคย build แล้ว
- ต้องถามผู้ใช้ว่าจะใช้เลขเวอร์ชันใด หรือยืนยันเลขที่เสนอก่อนแก้ไขไฟล์

## คำสั่ง build (Windows)
- `npm run dist` ใช้ไม่ได้ในโฟลเดอร์ที่มี `&` ใช้คำสั่งนี้แทน:
  `cd desktop-app; node node_modules\electron-builder\cli.js --win "-c.electronDist=node_modules\electron\dist"`

## การทดสอบ
- `better-sqlite3` ต้อง build สำหรับ Electron (ใช้ `npm run dev` ได้) ทำให้ `node --test` ด้วย Node ปกติใช้ไม่ได้
- รันเทสต์ทีละไฟล์ด้วย Electron:
  `cd desktop-app; $env:ELECTRON_RUN_AS_NODE=1; node_modules\electron\dist\electron.exe --test tests\<ไฟล์>.test.js`
