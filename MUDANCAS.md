# PontoZeno — o que mudou, como ativar a nuvem e como publicar

Entrega local, **nada foi publicado** (sem push, sem deploy). O `index.html` original enviado não foi alterado; todo o trabalho está nesta pasta.

## Estrutura entregue

```
pontozeno/
├── index.html          ← app atualizado (single-file, como antes)
├── MUDANCAS.md         ← este arquivo
└── supabase/
    └── schema.sql      ← schema + RLS + Storage, pronto para colar no Supabase
```

Observação sobre o repositório: o repo público tem `index.html` (idêntico ao arquivo enviado, conferido por hash) e um `adm.html`. O `adm.html` **não** foi copiado nem alterado aqui — ao publicar, substitua só o `index.html` e mantenha o `adm.html` como está no GitHub (se ele também tiver login compartilhado, vale revisar depois).

## Os 5 ajustes

### 1. Presença confirmada pelo líder (não presumida)
- Dia sem lançamento aparece como **“?” (a confirmar)** — a grade não nasce mais pré-marcada.
- Sábado, domingo e feriado só contam com lançamento explícito. Feriados nacionais fixos são reconhecidos; feriados locais entram em **Config → Feriados locais** (um por linha, `AAAA-MM-DD`).
- Painel no topo do Ponto mostra pendências e a **confirmação semanal por obra**: o líder (ou o dono) confirma a semana só quando não há presença “a confirmar” até hoje.
- Alertas automáticos: presenças a confirmar, semanas sem confirmação, mesma pessoa presente em duas obras no mesmo dia (por documento/nome), presenças acima dos dias regulares e ciclo com 0 faltas.
- **Migração sem perda:** registros antigos já marcados ficam intactos; dias regulares anteriores à data de migração continuam valendo como presença (como era antes), para não mudar valor de ciclo antigo. Da migração em diante, sem lançamento = “a confirmar”. Funcionário novo só entra na grade a partir do cadastro.

### 2. Usuário por pessoa, permissão e histórico
- Login individual substitui a senha única. A credencial que estava fixa no código foi **removida** (valor não reproduzido aqui) — troque essa senha onde ela ainda existir, porque ela já circulou.
- Perfis: **Dono** (tudo, aprova fechamento, usuários, Sheets, reset), **Financeiro** (lança/confere, não aprova nem gerencia usuários), **Líder** (só o ponto e a confirmação da própria obra), **Consulta** (só vê e exporta).
- **Histórico de alterações** (Config): quem criou/alterou/excluiu ponto, pagamento/folha, nota, funcionário, usuário e fechamento, com data/hora e valor anterior/novo quando viável.
- Configuração do Google Sheets só aparece para o Dono, depois do login. Reset de dados só do Dono, digitando `APAGAR` (usuários são mantidos).
- Na nuvem, os usuários são de verdade (Supabase Auth + tabela de perfis + RLS). O modo local é fallback/demo, sinalizado na tela.

### 3. Pix, passagem e bônus
- Cadastro ganhou: CPF/documento, telefone, chave Pix, nome do recebedor, **“Pix conferido”**, vínculo (diarista/CLT/prestador), passagem por dia e regra de bônus.
- Folha/Pagamentos: passagem = presenças confirmadas × valor/dia; bônus com **motivo e quem autorizou**; outros descontos; adiantamento; parcelas separadas na tela e no recibo.
- **Total líquido = salário − faltas + passagem + bônus − outros descontos − adiantamento.** Saldo = total líquido − já pago.
- Pagamento (valor pago ou status “Pago”) é **bloqueado sem Pix conferido**, com alerta visível na folha, pagamentos e lista de pagamento.

### 4. Fechamento com aprovação
- Status do ciclo: **aberto → conferido → aprovado (só Dono) → pago**, com botões na barra de fechamento (Ponto, Folha e Pagamentos).
- Aprovado trava a edição de ponto/folha/cadastro; só a **baixa** do pagamento pode ser lançada. Reabrir só o Dono, com registro no histórico (na nuvem, o banco também barra aprovar/reabrir sem ser dono).
- **Lista de pagamento por obra** exportável em **CSV e PDF** (nome, Pix, recebedor, total líquido, saldo, total por obra).
- Baixa com data, banco de origem e **anexo de comprovante** (foto/PDF até 8 MB; local fica no IndexedDB do aparelho, na nuvem vai para o Storage privado).

### 5. Notas fiscais emitidas (registro, sem integração)
- O módulo espelha as NFS-e emitidas no Portal Nacional: número, cliente/tomador, obra, emissão, bruto, **retenção real em R$** (preenchendo, ela manda no cálculo; em branco, usa os percentuais), líquido, **vencimento**, status de recebimento e **anexo PDF/XML** (até 8 MB).
- **Alerta de nota vencida e não recebida** no topo do módulo e selo “Vencida” na lista.
- Não emite nota nem fala com o Portal Nacional — é o espelho para controle e contas a receber.

## Nuvem (Supabase) — o que foi implementado

Aproveitando a base que já existia no código (tabela `dados` chave→JSON, realtime, Storage), foi completado:

- **Configuração inicial no app:** na tela de login, “☁️ Configurar / conectar nuvem (Supabase)” pede a URL do projeto e a chave pública (anon/publishable), guardadas só neste aparelho. Se colar a `service_role`, o app recusa. Em Config (Dono) dá para trocar de projeto ou desconectar.
- **Auth por usuário + perfis:** login pelo Supabase Auth; perfil (dono/financeiro/líder/consulta + obras do líder) na tabela `perfis`. O primeiro usuário criado vira Dono automaticamente; os próximos nascem inativos até o Dono ativar e definir perfil/obras em **Config → Usuários da nuvem**.
- **RLS por perfil/obra** (`supabase/schema.sql`): líder só lê/escreve ponto e confirmação da obra dele (e vê a equipe da obra sem salário); consulta não escreve; auditoria não se apaga pela API; aprovar/reabrir fechamento só dono, barrado também no banco; comprovantes em bucket privado só para dono/financeiro.
- **Sincronização:** online-first com cache local e fila — sem conexão, o app abre pela cópia local, marca “fila pendente” e sincroniza ao voltar a internet (última escrita vence por registro). Confirmações, fechamentos e auditoria entraram no mapa de sincronização.
- **Migração local → nuvem:** no primeiro login do Dono com a nuvem vazia, o app pergunta e envia os dados deste aparelho (funcionários, ponto, folha, notas, caixa, anexos). Faça isso no aparelho que tem os dados certos.

### Passo a passo para o Tadeu ativar (uma vez)

1. Crie um projeto gratuito em supabase.com (anote a senha do banco num lugar seguro — ela não vai no app nem no chat).
2. No projeto: **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. **Authentication → Users → Add user**: crie o seu usuário (e-mail + senha forte). O primeiro usuário vira **Dono** automaticamente.
4. **Authentication → Providers → Email**: desative “Allow new users to sign up” (ninguém se cadastra sozinho).
5. **Project Settings → API**: copie a **Project URL** e a chave **anon/publishable** (nunca a `service_role`).
6. Abra o app publicado, toque em **“☁️ Configurar / conectar nuvem (Supabase)”** na tela de login, cole URL e chave, e entre com seu e-mail/senha. Se a nuvem estiver vazia, confirme o envio dos dados deste aparelho.
7. Para cada pessoa da equipe: crie o login em **Authentication → Users → Add user**, depois no app em **Config → Usuários da nuvem** ative, escolha o perfil e (para líder) as obras com o nome exato.
8. Cada aparelho configura a nuvem uma vez (passo 6) e depois entra com o login individual.
9. Para a redefinição de senha por e-mail funcionar: **Authentication → URL Configuration** → **Site URL** e **Redirect URLs** com `https://zenoengenharia-maker.github.io/Pontozeno/`.

O que só dá para validar depois disso: login real, RLS com usuários de cada perfil, realtime entre dois aparelhos, upload/download de comprovante no Storage e a migração dos dados reais. Nada disso foi testado contra um projeto Supabase de verdade, porque não há projeto/chaves ainda — a lógica foi testada localmente com mocks (abaixo).

## Redefinição de senha (20/12/2026)

Pedido do Tadeu depois que a senha do usuário dono deu incorreta no login da nuvem. A tela de login ganhou abas próprias (sem prompt):

- **“Esqueci minha senha / Redefinir senha”** abre a aba de redefinição, com o e-mail pré-preenchido a partir do login, botão **“Enviar link de redefinição”** e voltar ao login. Com a nuvem configurada, chama `sb.auth.resetPasswordForEmail` com `redirectTo` para a própria página do app e mostra mensagem neutra (“se o e-mail tiver acesso, o link foi enviado”), sem revelar se a conta existe; limite de tentativas e falha de rede têm mensagem própria.
- Ao abrir o **link do e-mail** (`type=recovery` / evento `PASSWORD_RECOVERY`), o app mostra a aba **“Criar nova senha”** (nova senha + confirmação, mínimo 8 caracteres), salva com `sb.auth.updateUser`, limpa o hash da URL e entra com a sessão de recuperação (validando o perfil como num login normal). Link expirado/usado pede um novo link.
- **Sem nuvem configurada (modo local)**, a aba explica que a redefinição por e-mail exige conectar a nuvem primeiro e oferece o botão de configurar — não há recuperação local.
- Enter funciona na aba visível; login local, primeiro acesso e login da nuvem não mudaram.

> ⚠️ **Pré-requisito no Supabase:** o endereço do app precisa estar permitido para o link do e-mail voltar para ele. Em **Authentication → URL Configuration**, defina **Site URL** como `https://zenoengenharia-maker.github.io/Pontozeno/` e adicione o mesmo endereço em **Redirect URLs**. Sem isso, o Supabase ignora o `redirectTo` e o link cai na Site URL padrão.

Testes: `testes/redefinir-senha.test.js` (Node + jsdom, Supabase mockado) cobrindo abertura/fechamento das abas, pré-preenchimento, validação de e-mail e de senha (mín. 8 + confirmação), chamada de reset com `redirectTo`, mensagem neutra, limite de tentativas, abertura pelo hash de recovery sem auto-login, `updateUser`, limpeza do hash, entrada no app e o modo local.

## Primeiro acesso e usuários (modo local, sem nuvem)

1. Abra o app **antes de compartilhar o link**: a primeira tela pede nome, e-mail e senha e cria o usuário **Dono** (dados existentes são preservados).
2. Em **Config → Usuários**, crie Financeiro, Líder (com as obras dele) e Consulta, cada um com senha própria.
3. Senhas locais ficam com hash + salt no aparelho; o backup exportado **não** inclui hashes de senha.

## Como publicar no GitHub Pages (passo final, manual)

Não há credencial do GitHub aqui, então nada foi enviado. Para publicar:

1. Antes, no app atual, exporte um **backup** (Config) e guarde o arquivo.
2. No repositório `Pontozeno`, substitua o `index.html` pelo desta pasta (upload pela interface do GitHub ou `git push` do seu computador). Mantenha o `adm.html` como está.
3. Aguarde o GitHub Pages atualizar (1–2 min) e abra o link **você primeiro**: crie o Dono (modo local) ou conecte a nuvem (passo a passo acima) antes de passar o link para a equipe.
4. Teste um usuário de cada perfil e confira um ciclo conhecido (total da folha) antes de usar para pagar.
5. Na transição da funcionária: troque senhas compartilhadas antigas e revogue acessos no momento combinado — o app novo não deve ser compartilhado com a senha antiga.

Se preferir, esta pasta já está como repositório Git local com commit pronto; falta só o `git remote`/`push` com a sua credencial (ou o upload manual do `index.html`, que é o caminho mais simples).

## Testes executados (local, de verdade)

Servido localmente (HTTP 200) e testado em DOM simulado (Node + jsdom), sem erros de console no boot:

- **26/26** no modo local: primeiro acesso cria Dono preservando os dados; login errado recusado e correto aceito; dia sem lançamento = “a confirmar”; sábado só conta explícito; cálculo com passagem + bônus − descontos − adiantamento; legado pré-migração preserva presença; ciclo aprovado trava ponto; financeiro não aprova e dono aprova; pagamento bloqueado sem Pix conferido e liberado com; CSV da lista de pagamento com Pix e total; NF com retenção real (líquido) e alerta de vencida; líder restrito à obra e sem acesso à folha; consulta não altera pagamento; auditoria registra; backup sem hashes e com fechamentos/confirmações.
- **12/12** na lógica de nuvem com mocks: mapa de sincronização inclui confirmações/fechamento/auditoria e faz roundtrip; permissão de escrita por perfil (consulta nada, líder só ponto/confirmação, financeiro pagamento); recusa de `service_role` e aceite de anon/publishable.
- Sintaxe do JavaScript validada (`node --check`) e arquivo original conferido inalterado por hash.

Não testado: projeto Supabase real (Auth/RLS/Storage/realtime), impressão do PDF em navegador real, anexo de 8 MB no limite, e o `adm.html`.

## Limites honestos

- **Modo local não é segurança de verdade:** sem backend, quem tem o aparelho/navegador pode adulterar dados e histórico. Hash local só evita leitura casual da senha. Para uso com equipe, ative a nuvem.
- **Nuvem depende da ativação acima:** sem projeto Supabase criado e chaves conectadas, o app roda local. A chave anon/publishable é pública por desenho — quem protege os dados é o RLS; a `service_role` nunca pode ir para o app, GitHub ou chat.
- Sincronização é “última escrita vence” por registro; edição simultânea do mesmo registro em dois aparelhos pode sobrescrever. A fila offline reaplica as mudanças deste aparelho ao reconectar.
- Anexos têm limite de 8 MB. No modo local eles vivem no aparelho (IndexedDB): trocar de aparelho sem backup/nuvem perde os anexos.
- O app **não é folha oficial CLT** (eSocial/FGTS/holerite continuam com a contabilidade/sistema de folha) e **não emite NFS-e** (só registra as emitidas no Portal Nacional).
- Backup restaurado não traz usuários/senhas (de propósito): após restaurar, os logins locais continuam os do aparelho; na nuvem, os usuários são os do Supabase Auth.
- O `adm.html` do repositório não foi revisado nem alterado nesta entrega.

## Calendário 2027 — feriados, fins de semana e escala (19/12/2026)

Calendário embutido e **editável em Config → Calendário 2027** (desmarcar uma data tira a folga; dá para adicionar datas locais extras e ligar/desligar "ponto facultativo é folga"). As datas móveis são recalculadas pela Páscoa, então o calendário vale também para 2026, 2028 etc. — não é uma lista fixa só de 2027.

### Feriados de 2027 incluídos

| Data | Dia | Nome | Âmbito |
|---|---|---|---|
| 01/01 | sexta | Confraternização Universal | nacional |
| 26/03 | sexta | Paixão de Cristo (Sexta-feira Santa) | nacional |
| 21/04 | quarta | Tiradentes | nacional |
| 01/05 | sábado | Dia do Trabalho | nacional |
| 27/05 | quinta | Corpus Christi | **estadual (MA)** |
| 29/06 | terça | Dia de São Pedro | municipal (São Luís) |
| 28/07 | quarta | Adesão do Maranhão à Independência | estadual (MA) |
| 07/09 | terça | Independência do Brasil | nacional |
| 08/09 | quarta | Natividade de Nossa Senhora / Aniversário de São Luís | municipal (São Luís) |
| 12/10 | terça | Nossa Senhora Aparecida | nacional |
| 02/11 | terça | Finados | nacional |
| 15/11 | segunda | Proclamação da República | nacional |
| 20/11 | sábado | Dia Nacional de Zumbi e da Consciência Negra | nacional |
| 08/12 | quarta | Dia de Nossa Senhora da Conceição | municipal (São Luís) |
| 25/12 | sábado | Natal | nacional |

### Pontos facultativos de 2027 (separados de feriado)

08/02 e 09/02 Carnaval, 10/02 Quarta-feira de Cinzas, 25/03 Quinta-feira Santa, 30/06 Dia de São Marçal e 28/10 Dia do Servidor Público. Por padrão o app trata ponto facultativo como **folga** (obra parada), mas isso é configurável em Config. A portaria federal de pontos facultativos de 2027 ainda não tinha sido publicada nas fontes consultadas; a lista acima segue o decreto municipal de São Luís. Véspera de Natal/Ano-Novo (24 e 31/12) **não** entraram porque não constam do decreto municipal de 2027 — se a Zeno parar nesses dias, adicione em Config → datas extras (ex.: `2027-12-24;Véspera de Natal;facultativo`).

> Atenção ao Corpus Christi: o decreto municipal de São Luís o lista como ponto facultativo para a administração municipal, mas a **Lei estadual nº 11.539/2021** o instituiu como feriado estadual no Maranhão e o TJMA reconheceu a lei como constitucional em 06/03/2024 (ainda aguarda julgamento definitivo no STF). Para empresa privada no MA, o app trata 27/05/2027 como **feriado estadual**. Se a contabilidade orientar diferente, desmarque a data em Config.

### Regra por vínculo/jornada

- **Diarista (jornada seg–sex, padrão):** sábado, domingo, feriado e ponto facultativo aparecem na grade/escala marcados como folga (com o nome do feriado no cabeçalho e na faixa "Calendário do ciclo"), **não** contam como falta, **não** geram pendência de confirmação e **não** entram nos dias regulares do ciclo.
- **Trabalho excepcional** numa folga: tocar na célula pede o **motivo (obrigatório)** e lança a presença; o dia conta presença e passagem e paga **1 diária como adicional** (meio dia = meia diária), em coluna própria na Folha ("Extra FDS/feriado") e linha no recibo. Sem motivo, nada é lançado. O motivo sincroniza na nuvem (líder pode lançar na obra dele) e entra no backup.
- **CLT/fichado:** jornada padrão seg–sáb (sábado é dia normal); domingo e feriado só com lançamento excepcional + motivo. Jornada é editável por pessoa no cadastro (seg–sex / seg–sáb / seg–dom) e há a opção "feriado é dia normal para esta pessoa".
- Alertas e confirmação semanal respeitam a escala de cada um: pendência só em dia regular; trabalho fora da escala e excepcional sem motivo geram alerta próprio.

### Migração e impacto no ciclo atual

- O calendário novo vale **da data de ativação em diante** (`cfg.calendarioEm`, gravada no primeiro uso da versão nova). Dias anteriores seguem a regra antiga, então **valor de ciclo passado não muda** (ex.: falta lançada no Carnaval de 2026 continua falta; domingo trabalhado antes da ativação não gera adicional retroativo).
- **Ciclo atual aberto (15/12/2026–14/01/2027)** recalcula os dias regulares: **21 dias** (seg–sex, fora 25/12 e 01/01 e os fins de semana). Como o salário é mensal fixo com desconto por falta, o total só muda se houver falta lançada em dia que virou folga ou trabalho excepcional novo (que passa a pagar a diária adicional). Presenças já lançadas não são apagadas.
- Ao **aprovar** um fechamento, o app grava uma foto dos valores por funcionário (snapshot): ciclo aprovado/pago não muda de valor mesmo se registro ou calendário forem editados depois. Reabrir (só Dono) volta a calcular ao vivo; aprovar de novo grava nova foto.

### Fontes consultadas (19/12/2026)

- Decreto municipal de São Luís nº 63.146, de 27/11/2026 — calendário de feriados e pontos facultativos de 2027 (Diário Oficial do Município): https://diariooficial.saoluis.ma.gov.br/api/matters/5293/view
- TJMA — constitucionalidade da Lei estadual nº 11.539/2021 (Corpus Christi feriado estadual): https://www.tjma.jus.br/midia/tj/noticia/512660/tjma-julga-constitucional-lei-que-tornou-corpus-christi-feriado-estadual
- Fecomércio-MA — Corpus Christi feriado estadual em vigor, aguardando STF: https://fecomercio-ma.com.br/2025/05/29/funcionamento-do-comercio-da-grande-ilha-no-feriado-de-corpus-christi
- Feriados nacionais 2027 e base legal (Leis 662/1949, 6.802/1980, 9.093/1995, 14.759/2023; Páscoa em 28/03/2027): https://www.dhl.com/discover/pt-br/enviar-com-a-dhl/feriados-2027 e https://headless.rankia.com.br/calendario-2027-feriados-nacionais/
- Feriado estadual de 28/07 (Lei estadual nº 2.457/1964, redação da Lei nº 10.520/2016): https://feriados.net.br/2027/ma/

### Testes do calendário

`testes/calendario.test.js` (Node + jsdom, 21/21): Páscoa/datas móveis de 2027; feriado nacional, estadual e municipal reconhecidos; facultativos separados; ciclo 15/12/2026–14/01/2027 com 21 dias regulares e sem pendência em FDS/feriado; domingo excepcional com motivo contando presença/passagem/adicional e sem motivo não lançando; CLT com sábado normal; facultativo configurável; remover/adicionar data em Config; ciclo antigo sem mudança de valor; snapshot do ciclo aprovado; grade e Config exibindo o calendário; motivo no mapa de sincronização da nuvem. Os testes anteriores (26 + 12) não estavam no repositório; o boot foi conferido sem erros de console no DOM simulado e o arquivo servido localmente (HTTP 200).

## Nuvem embutida (20/12/2026)

- A conexão padrão do Supabase (URL do projeto pontozeno + publishable key, que é pública por desenho; a proteção é login + RLS) passou a vir embutida no app: abrir o link já cai na tela de login da nuvem, sem colar URL/chave em cada aparelho.
- Configuração salva no aparelho (Config → Trocar projeto, só Dono) continua tendo prioridade; "Desconectar" grava modo local neste aparelho e o app volta a funcionar só localmente.
- Nenhuma chave secreta (service_role) no código; trocar projeto continua recusando service_role.
- Testes: `testes/nuvem-embutida.test.js` 6/6 e sintaxe JS conferida. As suítes com jsdom (calendário/redefinição) não rodaram neste ambiente por falta do módulo jsdom.
