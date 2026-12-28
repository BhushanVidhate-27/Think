import {Store} from './store.mjs';
import {fileURLToPath} from 'node:url';
const [email,status]=process.argv.slice(2);
if(!email||!['on','off'].includes(status)){console.error('Usage: node --env-file-if-exists=.env apps/think-web/src/entitlement.mjs user@example.com on|off');process.exit(2)}
const store=new Store(process.env.THINK_DB_PATH_WEB||fileURLToPath(new URL('../../../data/think.sqlite',import.meta.url)));
try {const changed=store.entitlement(email.trim().toLowerCase(),status==='on');console.log(changed?'Analytics entitlement updated.':'No matching user.');if(!changed)process.exitCode=1} finally {store.close()}
