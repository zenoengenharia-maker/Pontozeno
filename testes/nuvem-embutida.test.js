// Testes da conexão de nuvem embutida (20/12/2026)
// Rodar: node testes/nuvem-embutida.test.js
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let ok = 0, fail = 0;
function t(nome, cond) { if (cond) { ok++; } else { fail++; console.log('FALHOU:', nome); } }

t('URL padrão embutida', html.includes("SUPABASE_URL_PADRAO='https://hwodbuipykmpxkdhsecb.supabase.co'"));
t('publishable key padrão embutida', /SUPABASE_KEY_PADRAO='sb_publishable_[A-Za-z0-9_-]+'/.test(html));
t('sem service_role no código', !html.includes('service_role\':') && !/sb_secret_/.test(html));
t('config salva no aparelho tem prioridade', html.includes('_sbCfg.url||SUPABASE_URL_PADRAO') && html.includes('_sbCfg.anonKey||SUPABASE_KEY_PADRAO'));
t('desconectar volta ao modo local', html.includes("{local:true}") && html.includes("_sbCfg.local?'':"));
t('trocar projeto continua recusando service_role', html.includes('chavePareceServiceRole(key)'));

console.log(`${ok}/${ok + fail} testes da nuvem embutida`);
process.exit(fail ? 1 : 0);
