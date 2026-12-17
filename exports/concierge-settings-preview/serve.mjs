import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existingProject} from '../../existing-client.mjs';
import {createStore} from '../../store.mjs';
const dir=await mkdtemp(join(tmpdir(),'concierge-ui-'));process.env.STUDIO_DATA_DIR=dir;process.env.PORT=process.env.STUDIO_PORT='49328';
const p=existingProject('חנות בדיקה',{dbName:'test'},[{id:'1',name:'ספר',stockStatus:'instock',price:80}]);p.concierge={enabled:true};await createStore(dir).save(p);
const {app}=await import('../../server.mjs');app.listen(49328,'127.0.0.1',()=>console.log('Ready '+p.id));
