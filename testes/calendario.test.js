// Testes do calendário 2027 (Node + jsdom). Rodar: NODE_PATH=<pasta-com-jsdom>/node_modules node testes/calendario.test.js
const fs=require('fs'),path=require('path');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
let promptResp='Mutirão de entrega';
const dom=new JSDOM(html,{url:'https://exemplo.local/',runScripts:'dangerously',pretendToBeVisual:true,
  beforeParse(w){
    w.localStorage.setItem('z_cfg',JSON.stringify({diaInicio:15,migracaoPresencaEm:'2026-12-19',calendarioEm:'2026-12-19',facultativoFolga:true,calRemovidos:[],calExtras:[],feriados:[]}));
    w.localStorage.setItem('z_funcs',JSON.stringify([
      {id:1,nome:'DIARISTA TESTE',funcao:'Pedreiro',obra:'Mikonos',diaria:89.45,salario:1789,admissao:'',status:'Ativo',vinculo:'diarista',diasSemana:[1,2,3,4,5],passagemDia:10,pix:'x',pixNome:'X',pixConferido:true},
      {id:2,nome:'CLT TESTE',funcao:'Encarregado',obra:'Mikonos',diaria:150,salario:3000,admissao:'',status:'Ativo',vinculo:'CLT',diasSemana:[1,2,3,4,5,6],passagemDia:0,pix:'y',pixNome:'Y',pixConferido:true}
    ]));
    w.localStorage.setItem('z_obras',JSON.stringify(['Mikonos']));
    w.prompt=()=>promptResp; w.confirm=()=>true; w.alert=()=>{};
    w.URL.createObjectURL=()=>'blob:x'; w.URL.revokeObjectURL=()=>{};
  }});
const w=dom.window, ev=c=>w.eval(c);
async function main(){
await new Promise(r=>{if(w.document.readyState==='complete')r();else w.addEventListener('load',r);});
await new Promise(r=>setTimeout(r,50));
let ok=0,falhas=[];
function t(nome,cond,extra){ if(cond){ok++;console.log('ok -',nome);} else {falhas.push(nome);console.log('FALHOU -',nome,extra??'');} }
ev(`S.papel='dono';S.email='dono@teste';S.usuarioAtual={nome:'Dono',email:'dono@teste',papel:'dono'};S.ano=2026;S.mes=11;S.obra='Todas';normalizarDados();`);

// Datas móveis e feriados 2027
t('Páscoa 2027 = 28/03',ev(`pascoaISO(2027)==='2027-03-28'`));
t('Sexta-feira Santa 26/03 feriado nacional',ev(`eventoDia('2027-03-26')?.tipo==='feriado'&&eventoDia('2027-03-26')?.ambito==='nacional'`));
t('Carnaval 08 e 09/02 facultativo',ev(`facultativo('2027-02-08')&&facultativo('2027-02-09')&&facultativo('2027-02-10')`));
t('Corpus Christi 27/05 feriado estadual MA',ev(`eventoDia('2027-05-27')?.tipo==='feriado'&&/estadual/.test(eventoDia('2027-05-27').ambito)`));
t('Adesão MA 28/07 feriado estadual',ev(`feriado('2027-07-28')`));
t('Municipais São Luís 29/06, 08/09, 08/12',ev(`feriado('2027-06-29')&&feriado('2027-09-08')&&feriado('2027-12-08')`));
t('Nacionais 2027 completos',ev(`['2027-01-01','2027-04-21','2027-05-01','2027-09-07','2027-10-12','2027-11-02','2027-11-15','2027-11-20','2027-12-25'].every(feriado)`));
t('São Marçal 30/06 e Servidor 28/10 facultativos',ev(`facultativo('2027-06-30')&&facultativo('2027-10-28')`));

// Ciclo cruzando o ano 15/12/2026–14/01/2027
t('Dias úteis do ciclo cruzando o ano = 21 (sem 25/12, 01/01 e FDS)',ev(`diasUteis(2026,11).length===21`),ev(`diasUteis(2026,11).length`));
t('Diarista: sábado/domingo/feriado = folga, sem falta nem pendência',ev(`
  getStCiclo(1,'2026-12-19','2026-12')==='—'&&getStCiclo(1,'2026-12-20','2026-12')==='—'&&
  getStCiclo(1,'2026-12-25','2026-12')==='—'&&getStCiclo(1,'2027-01-01','2026-12')==='—'&&
  (()=>{const c=calcFunc(S.funcs[0],'2026-12');return c.fa===0&&c.total===21&&c.pendentes===17;})()`),
  ev(`JSON.stringify(calcFunc(S.funcs[0],'2026-12'))`));

// Excepcional em domingo conta e paga
ev(`S.registros['2026-12']={1:{'2027-01-03':'P'}};S.motivos['2026-12']={1:{'2027-01-03':'Mutirão'}};`);
t('Domingo excepcional conta presença, passagem e adicional de 1 diária',ev(`
  (()=>{const c=calcFunc(S.funcs[0],'2026-12');return c.diasExcepcionais===1&&c.extra===89.45&&c.passagem===50&&c.semMotivo===0;})()`),
  ev(`JSON.stringify(calcFunc(S.funcs[0],'2026-12'))`));

// cicloPonto pede motivo e cancela sem motivo
ev(`S.registros['2026-12']={};S.motivos['2026-12']={};cicloPonto(1,'2026-12-19');`);
t('Toque no sábado lança P com motivo do prompt',ev(`S.registros['2026-12'][1]['2026-12-19']==='P'&&S.motivos['2026-12'][1]['2026-12-19']==='Mutirão de entrega'`));
promptResp='';
ev(`cicloPonto(1,'2026-12-26');`);
t('Sem motivo, nada é lançado na folga',ev(`!S.registros['2026-12'][1]['2026-12-26']`));
promptResp='Ok';

// CLT sábado normal; domingo/feriado não
t('CLT: sábado é dia normal, domingo e feriado não',ev(`
  diaRegularPessoa(S.funcs[1],'2027-01-02')===true&&diaRegularPessoa(S.funcs[1],'2027-01-03')===false&&diaRegularPessoa(S.funcs[1],'2027-07-28')===false&&diaRegularPessoa(S.funcs[0],'2027-01-02')===false`));

// Facultativo configurável
t('Carnaval é folga do diarista; desligando a opção vira dia regular',ev(`
  diaRegularPessoa(S.funcs[0],'2027-02-08')===false&&(()=>{S.cfg.facultativoFolga=false;const r=diaRegularPessoa(S.funcs[0],'2027-02-08');S.cfg.facultativoFolga=true;return r===true;})()`));

// Edição do calendário: remover e extra
t('Remover 28/07 e adicionar extra local funciona',ev(`
  (()=>{S.cfg.calRemovidos=['2027-07-28'];S.cfg.calExtras=[{data:'2027-12-24',nome:'Véspera de Natal',tipo:'facultativo'}];
  const r=!feriado('2027-07-28')&&facultativo('2027-12-24')&&diaRegularPessoa(S.funcs[0],'2027-07-28')===true;
  S.cfg.calRemovidos=[];S.cfg.calExtras=[];return r;})()`));

// Legado: antes da ativação, regra antiga (valor de ciclo passado não muda)
ev(`S.registros['2026-02']={1:{'2026-02-16':'F','2026-02-15':'P'}};`);
t('Ciclo antigo: falta no Carnaval 2026 continua falta e domingo não gera adicional',ev(`
  (()=>{const c=calcFunc(S.funcs[0],'2026-02');return c.fa===1&&c.extra===0;})()`),
  ev(`JSON.stringify(calcFunc(S.funcs[0],'2026-02'))`));

// Snapshot do ciclo aprovado congela o valor
ev(`S.ano=2027;S.mes=5;S.fechamentos['2027-06']={status:'conferido',historico:[]};transicaoCiclo('aprovado');`);
const recAprovado=ev(`calcFunc(S.funcs[0],'2027-06').rec`);
ev(`S.registros['2027-06']={1:{'2027-06-16':'F','2027-06-17':'F'}};`);
t('Ciclo aprovado mantém valor mesmo se registro mudar depois (snapshot)',ev(`calcFunc(S.funcs[0],'2027-06').rec`)===recAprovado,recAprovado);

// Render: grade mostra feriado e Config lista o calendário
ev(`S.ano=2026;S.mes=11;S.fechamentos={};`);
const ponto=ev(`renderPonto()`);
t('Grade mostra faixa com Natal e Confraternização e marca feriado',/Natal/.test(ponto)&&/Confraternização/.test(ponto)&&/th-feriado/.test(ponto));
const cfg=ev(`renderConfig()`);
t('Config lista Calendário 2027 com Corpus Christi e facultativos',/Calendário 2027/.test(cfg)&&/Corpus Christi/.test(cfg)&&/Ponto facultativo/.test(cfg)&&/cal-ativo/.test(cfg));

// Nuvem: motivo sincroniza e líder pode escrever
ev(`S.motivos['2026-12']={1:{'2026-12-19':'Mutirão'}};`);
t('mapaChaves inclui motivo e líder pode escrever motivo da obra',ev(`
  mapaChaves()['motivo:2026-12:1']?.['2026-12-19']==='Mutirão'&&(()=>{S.papel='lider';const r=podeEscrever('motivo:2026-12:1');S.papel='dono';return r;})()`));

console.log(`\n${ok} passaram, ${falhas.length} falharam`);
process.exit(falhas.length?1:0);
}
main().catch(e=>{console.error(e);process.exit(1);});
