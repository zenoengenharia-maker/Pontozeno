// Testes da aba de redefinição de senha (Node + jsdom, Supabase mockado).
// Rodar: NODE_PATH=<pasta-com-jsdom>/node_modules node testes/redefinir-senha.test.js
const fs=require('fs'),path=require('path');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
let ok=0;const falhas=[];
function t(nome,cond,extra){if(cond){ok++;console.log('ok -',nome);}else{falhas.push(nome);console.log('FALHOU -',nome,extra??'');}}
const espera=ms=>new Promise(r=>setTimeout(r,ms));

function mockSupabase(chamadas){
  const user={id:'u1',email:'zenoengenharia@gmail.com'};
  const chain=tabela=>({
    select(){return this;},eq(){return this;},order(){return this;},
    range(){return Promise.resolve({data:[{chave:'obras',valor:['Mikonos']}],error:null});},
    maybeSingle(){return Promise.resolve({data:{user_id:'u1',nome:'Tadeu',email:user.email,papel:'dono',obras:[],ativo:true},error:null});},
    then(res){res({data:[],error:null});}
  });
  return {createClient:()=>({
    auth:{
      onAuthStateChange(cb){chamadas.authCb=cb;return{data:{subscription:{unsubscribe(){}}}};},
      getSession:async()=>{chamadas.getSession=(chamadas.getSession||0)+1;return{data:{session:null}};},
      resetPasswordForEmail:async(email,opts)=>{chamadas.reset={email,opts};return chamadas.resetErro?{error:chamadas.resetErro}:{data:{},error:null};},
      updateUser:async(obj)=>{chamadas.update=obj;return chamadas.updateErro?{data:null,error:chamadas.updateErro}:{data:{user},error:null};},
      signOut:async()=>({error:null})
    },
    from:chain,
    rpc:async()=>({data:false,error:null}),
    channel:()=>({on(){return this;},subscribe(){return this;}}),
    removeChannel:()=>{}
  })};
}

function abrir(url,comNuvem,chamadas){
  return new JSDOM(html,{url,runScripts:'dangerously',pretendToBeVisual:true,
    beforeParse(w){
      if(comNuvem)w.localStorage.setItem('z_supabase_cfg',JSON.stringify({url:'https://projeto.supabase.co',anonKey:'sb_publishable_teste'}));
      w.supabase=mockSupabase(chamadas);
      w.prompt=()=>'x';w.confirm=()=>true;w.alert=()=>{};
      w.URL.createObjectURL=()=>'blob:x';w.URL.revokeObjectURL=()=>{};
    }});
}
async function pronto(dom){const w=dom.window;await new Promise(r=>{if(w.document.readyState==='complete')r();else w.addEventListener('load',r);});await espera(60);return w;}

async function main(){
  // ── A) Nuvem configurada: pedir link ──
  let ch={};let w=await pronto(abrir('https://zenoengenharia-maker.github.io/Pontozeno/',true,ch));
  let d=w.document;
  t('boot sem erro, aba login visível',d.getElementById('loginPanel').style.display!=='none');
  d.getElementById('inputEmail').value='zenoengenharia@gmail.com';
  w.eval('abrirRedefinirSenha()');
  t('abre aba reset e esconde login',d.getElementById('resetPanel').style.display==='flex'&&d.getElementById('loginPanel').style.display==='none');
  t('e-mail pré-preenchido do login',d.getElementById('inputResetEmail').value==='zenoengenharia@gmail.com');
  d.getElementById('inputResetEmail').value='invalido';
  await w.eval('enviarLinkRedefinicao()');
  t('e-mail inválido não chama reset',!ch.reset&&/válido/.test(d.getElementById('resetMsg').textContent));
  d.getElementById('inputResetEmail').value='ZenoEngenharia@Gmail.com';
  await w.eval('enviarLinkRedefinicao()');
  t('reset chamado com e-mail normalizado',ch.reset&&ch.reset.email==='zenoengenharia@gmail.com');
  t('redirectTo = origin+pathname',ch.reset&&ch.reset.opts.redirectTo==='https://zenoengenharia-maker.github.io/Pontozeno/',ch.reset&&ch.reset.opts.redirectTo);
  t('mensagem neutra de sucesso',/Se o e-mail tiver acesso/.test(d.getElementById('resetMsg').textContent)&&d.getElementById('resetMsg').className==='success-msg');
  ch.resetErro={status:429,message:'rate limit exceeded'};
  await w.eval('enviarLinkRedefinicao()');
  t('limite de tentativas com mensagem clara',/Muitas tentativas/.test(d.getElementById('resetMsg').textContent));
  w.eval('voltarAoLogin()');
  t('volta ao login',d.getElementById('loginPanel').style.display==='flex'&&d.getElementById('resetPanel').style.display==='none');

  // ── B) Link do e-mail (type=recovery): criar nova senha ──
  ch={};w=await pronto(abrir('https://zenoengenharia-maker.github.io/Pontozeno/#access_token=x&type=recovery',true,ch));
  d=w.document;
  t('hash recovery abre aba nova senha',d.getElementById('novaSenhaPanel').style.display==='flex');
  t('recovery não faz auto-login',!ch.getSession);
  d.getElementById('inputNovaSenha').value='curta';d.getElementById('inputNovaSenhaConf').value='curta';
  await w.eval('salvarNovaSenhaRecuperacao()');
  t('senha < 8 recusada sem chamar update',!ch.update&&/8 caracteres/.test(d.getElementById('novaSenhaMsg').textContent));
  d.getElementById('inputNovaSenha').value='senha-nova-123';d.getElementById('inputNovaSenhaConf').value='outra-senha-123';
  await w.eval('salvarNovaSenhaRecuperacao()');
  t('confirmação divergente recusada',!ch.update&&/não conferem/.test(d.getElementById('novaSenhaMsg').textContent));
  d.getElementById('inputNovaSenhaConf').value='senha-nova-123';
  await w.eval('salvarNovaSenhaRecuperacao()');await espera(80);
  t('updateUser chamado com a nova senha',ch.update&&ch.update.password==='senha-nova-123');
  t('hash limpo da URL',w.location.hash==='',w.location.href);
  t('entrou no app com a sessão de recuperação',d.getElementById('appScreen').classList.contains('active'));

  // ── C) Modo local: explica e oferece conectar nuvem ──
  ch={};w=await pronto(abrir('https://zenoengenharia-maker.github.io/Pontozeno/',false,ch));
  d=w.document;
  w.eval('abrirRedefinirSenha()');
  t('local: aviso de conectar nuvem visível',d.getElementById('resetLocalAviso').style.display==='block');
  t('local: botão enviar oculto, configurar visível',d.getElementById('btnEnviarReset').style.display==='none'&&d.getElementById('btnResetConfigNuvem').style.display==='flex');
  await w.eval('enviarLinkRedefinicao()');
  t('local: não chama reset',!ch.reset);

  console.log(`\n${ok} ok, ${falhas.length} falhas`);
  process.exit(falhas.length?1:0); // timers do app manteriam o processo vivo
}
main().catch(e=>{console.error(e);process.exit(1);});
