# App de corrida — v1.5

App web (PWA) de planos de corrida, no estilo do Runna, com planos baseados em evidência científica.

## Como usar (PWA no GitHub Pages)
1. No GitHub cria um repositório novo, por exemplo `app-corrida` (público: o GitHub Pages grátis precisa disso;
   só fica público o código, os teus treinos ficam no telemóvel).
2. Na página do repositório: **Add file → Upload files** e arrasta todo o conteúdo desta pasta (incluindo as
   pastas `docs`, `src`, `assets`, `test`). **Commit changes**.
3. **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, pasta `/docs`,
   **Save**. Em 1–2 minutos fica em `https://<o-teu-utilizador>.github.io/app-corrida/`.
4. No Android abre esse endereço no Chrome → menu ⋮ → **Instalar app** (ou *Adicionar ao ecrã principal*).
   Fica com ícone, abre em ecrã inteiro e funciona sem internet.

Atualizações: substituir os ficheiros da pasta `docs/` no GitHub; a app atualiza-se sozinha na abertura seguinte.
Dados: ficam no telemóvel. Em **Progresso → Cópia de segurança** exportas/importas um ficheiro JSON.

## Desenvolvimento
- `npm test` — testes do motor. `npm run build` — gera `docs/` (PWA) e `dist/index.html` (ficheiro único).
- Ícones: `python3 tools_icons.py` (precisa de Pillow). Fontes Inter e Barlow Condensed incluídas (licença OFL).

## Estrutura
- `src/engine.js` — motor de planos (sem dependências; funciona no browser e em Node).
- `src/app.js` — interface (ecrãs Criar plano, Plano, Treino, Evolução, Progresso).
- `src/styles.css`, `src/index.template.html` — aspeto e página base.
- `build.js` — gera `docs/` (PWA: manifesto, ícones, service worker, fontes) e `dist/index.html`.
- `src/sw.js` — service worker (modo offline). `assets/` — ícones e fontes.
- `test/engine.test.js` — testes do motor (`npm test`).

## Base científica do motor
- Ritmos: VDOT de Daniels & Gilbert (fórmulas originais de 1979). Testado: 5 km em 20:00 → VDOT 49,8;
  fácil 5:08–5:27/km; VDOT 51 → limiar ≈ 4:11, intervalos ≈ 3:51, maratona ≈ 4:27 (tabelas de Daniels).
- Limites por sessão (Daniels): intervalos ≤ min(8% do volume semanal, 10 km); limiar ≤ 10% (mínimo prático 20 min);
  repetições ≤ 5%.
- Distribuição ~80/20: 2 sessões de qualidade por semana, o resto fácil. Com 3 dias por semana: 1 qualidade
  (alternando limiar/intervalos de semana para semana) + 1 fácil com acelerações + longo.
- Nenhuma corrida fácil passa de ~85% do longo.
- Periodização: base → desenvolvimento → específico → afinação/teste; descarga a cada 4.ª semana (~75% do volume);
  volume sobe ≤ 10%/semana.
- Modos: "Prova com data" (5 km a maratona, 6–24 semanas) e "Melhorar ritmo" (10 km ou 21,1 km, 8/10/12 semanas,
  termina com teste). Sem tempo atual → teste de 5 km na semana 1.

## Progressão (v0.2)
- Ritmos por semana: +1 VDOT a cada 4 semanas desde a última medição (teste/prova), no máximo +3 — regra de Daniels
  ("sem prova, se o treino corre bem, +1 VDOT a cada 4-6 semanas, nunca mais depressa"). Semanas difíceis atrasam a
  subida; um teste recalcula e reinicia a contagem.
- Sessões: o formato avança dentro de cada fase (limiar 5 min → 20 min seguidos; intervalos 400 m → 1-1,2 km;
  repetições 200 → 400 m), com o trabalho total sempre dentro dos limites de Daniels.
- Força: base → carga → potência → manutenção.

## Sincronização telemóvel ↔ PC (v1.5)
- Servidor próprio na Cloudflare (gratuito): `server/worker.js` + KV. Guia passo a passo em `server/LEIA-ME.md`.
- Protegido por código de acesso (segredo SYNC_TOKEN); só aceita pedidos do site da app.
- A app sincroniza ao abrir, ao voltar a ela, ao recuperar a rede e após cada alteração. Alterações feitas
  nos dois aparelhos juntam-se (o mais recente ganha; apagados não reaparecem; plano novo substitui o antigo).
- Testes: `test/sync.test.js` (junção) e `test/worker.test.mjs` (servidor); `server/dev.mjs` imita a Cloudflare.

## CSV do Garmin Connect (v1.4.1)
- Importa a lista "Exportar CSV" da página Atividades do Garmin Connect (colunas em português, inglês ou
  espanhol; vírgula ou ponto e vírgula; só corridas). Dá a base e o volume de uma vez, só com totais.
- Se depois importares o "Exportar original" da mesma corrida, a app substitui-a pela versão completa.

## Treinos no relógio (v1.4)
- Cada treino (ou a semana toda, em .zip) descarrega-se como ficheiro .FIT de treino estruturado: aquecimento,
  blocos com repetições, recuperações e arrefecimento, com alvos de ritmo. Codificador próprio, validado com o
  descodificador oficial da Garmin (`@garmin/fitsdk`, só para os testes).
- Copiar para o relógio: cabo USB → pasta GARMIN/NewFiles → no relógio, Corrida → Treinos.
  (A API pessoal da Garmin só lê dados; enviar treinos pela internet exige a Training API, que é só para empresas.)

## Atividades (v1.3)
- Importa corridas em .FIT (Garmin), .GPX (Strava e outros), .TCX e .zip (incluindo o "Exportar original" do
  Garmin Connect e zips dentro de zips do export completo da conta). Só corridas; duplicados ignorados.
- Leitor .FIT próprio (sem bibliotecas), testado contra o `fitparse` com ficheiros gerados pelo `fit-tool`.
- Por corrida: distância, tempo, ritmo, FC média/máx., subida, voltas e melhores esforços (1 km a maratona).
- Registo manual de corridas (dia, km, tempo, FC).
- Ligação ao plano: cada corrida marca o treino desse dia (ou do dia ao lado, se o mudaste); um teste ou prova
  importado recalcula os ritmos. O registo manual de "Marcar como feito" continua a funcionar.
- Base inicial: a partir das últimas 8 semanas preenche o volume (média de 4 semanas), os dias por semana e a
  forma atual (melhor VDOT dos melhores esforços ≥ 3 km — prudente, porque treinos não são provas).
- Progresso: volume real por semana e evolução das últimas 12 semanas (forma e eficiência aeróbia nas
  corridas fáceis, em m/min por batimento).
- Corrigido: os avisos ao desaparecer apagavam o que estava a ser escrito num formulário.

## Revisão v1.2
- Teste em massa (`test/fuzz.test.js`): ~2 350 planos (todos os modos, distâncias 5–42 km, 3–6 dias, 10–110 km/sem.,
  6–24 semanas) e uso simulado semana a semana, a verificar ritmos, limites, volumes, dias, ids e prova final.
- Corrigido: volumes baixos (< 25 km) com semanas muito acima do alvo e longo mais curto que as outras corridas —
  agora 1 qualidade/semana, aquecimentos mais curtos, longo ≥ maior corrida da semana (mín. 6 km).
- Corrigido: a prova podia mudar de dia ou desaparecer ao ajustar os dias da última semana (fica sempre fixa).
- Corrigido: contas de datas erravam um dia depois da mudança para a hora de verão.
- Corrigido: era possível fechar semanas fora de ordem; agora fecham-se por ordem e a app avisa das que ficaram por fechar.
- Corrigido: num telemóvel novo não havia forma de importar a cópia de segurança (agora no ecrã inicial).
- Avisos de volume insuficiente também no modo "Melhorar ritmo"; volume semanal validado (5–200 km).

## Objetivos e fim do plano (v1.1)
- Prova à medida: qualquer distância de 3 a 50 km (usa o perfil de treino da distância-padrão mais próxima),
  objetivo em tempo final ou ritmo/km, e a prova fica no dia da semana certo.
- Avaliação do objetivo (Daniels: ~1 VDOT a cada 4–6 semanas sem provas): realista, ambicioso ou irrealista.
  Se for irrealista: ajustar para o tempo provável, escolher uma prova mais tarde, ou manter — os ritmos de treino
  seguem a forma real e há 2 testes a meio do plano. Volume e dias insuficientes para a distância são sinalizados.
- Todos os planos terminam com uma prova ou um teste (melhorar ritmo: teste na distância; manutenção: 5 km).
- Fim do plano: resumo (tempo final, VDOT, previsões 5/10/21/42 km), recuperação de 1 dia fácil por cada 3 km
  de prova, e três caminhos: continuar a melhorar, manutenção (6 semanas, termina com teste de 5 km) ou nova prova
  — já com os teus ritmos e volume atuais.

## Dias e semanas falhadas (v0.3)
- Mudar de dia: troca um treino com outro dia da semana; a app avisa quando ficam treinos duros em dias seguidos
  e recomenda o melhor dia livre.
- Poucos dias livres: indicas os dias e a semana é reorganizada com os treinos mais importantes da fase
  (base: limiar; desenvolvimento: intervalos; específico: ritmo de prova), depois o longo, pela ordem original.
- Semana sem corridas: ritmos ajustados com a tabela de Daniels de regresso após paragem (até 5 dias: sem ajuste;
  7 dias: 99,4%; 14 dias: 97,3%; 28 dias: 93,1%; menos perda com treino cruzado), semana seguinte de reentrada
  (≈65% do volume, só fácil) e progressão recuada. Em modo prova, avisa se o objetivo deve ser revisto.
- Semana com só 1 corrida: segura a progressão e baixa 5% de volume.

## Adaptação
- Teste ou prova registado → VDOT e ritmos recalculados de imediato.
- "Concluir semana": < 60% das sessões feitas ou esforço médio da qualidade ≥ 9/10 → a semana seguinte repete o
  degrau de progressão com −5% de volume. Duas semanas seguidas tudo feito com esforço ≤ 6/10 → ritmos +0,5 VDOT.
- A "estimativa no fim" usa o VDOT previsto para a última semana, assumindo que cumpres o plano.

## Próximos passos
1. Integração Garmin (Training API): precisa de conta no Garmin Connect Developer Program, um pequeno servidor
   para o OAuth e para enviar os treinos. `RunEngine.toStructured()` já gera os treinos em passos
   (aquecimento, repetir N×, alvo de ritmo) prontos a converter.
2. Importar atividades feitas (para marcar treinos e ajustar automaticamente).
3. Afinar regras de adaptação com dados reais de uso.
