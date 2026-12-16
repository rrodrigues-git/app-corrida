# Servidor de sincronização (Cloudflare, gratuito)

Serve para o telemóvel e o PC verem os mesmos dados. Fica na tua conta da Cloudflare;
só quem tiver o teu código de acesso consegue ler ou gravar.

## 1. Gerar o código na app
App → **Progresso → Sincronização → Ligar sincronização → Gerar código novo → Copiar código**.
Guarda-o (por ex. no gestor de passwords). Não o partilhes.

## 2. Criar o servidor (Worker)
1. Entra em **dash.cloudflare.com** (cria conta gratuita, se ainda não tiveres).
2. **Workers & Pages → Create application** → escolhe o modelo **Hello World** → dá o nome
   `app-corrida-sync` → **Deploy**.
3. Carrega em **Edit code**, apaga tudo o que lá está e cola o conteúdo de `server/worker.js`
   (no GitHub: abre o ficheiro → botão **Copy raw file**). **Deploy**.

## 3. Criar o armazenamento (KV) e ligá-lo
1. **Storage & Databases → Workers KV → Create instance** → nome `app-corrida` → **Create**.
2. Volta ao Worker `app-corrida-sync` → separador **Bindings → Add binding → KV namespace**.
   **Variable name:** `DATA` · namespace: `app-corrida` → **Add binding**.

## 4. Guardar o código de acesso no servidor
Worker → **Settings → Variables and Secrets → Add** → tipo **Secret** ·
**Variable name:** `SYNC_TOKEN` · **Value:** o código do passo 1 → **Deploy**.

## 5. Ligar a app
1. Copia o endereço do Worker (aparece no topo, termina em `.workers.dev`).
2. No telemóvel: **Progresso → Sincronização** → cola o endereço e o código → **Ligar e sincronizar**.
3. No PC (abre `https://rrodrigues-git.github.io/app-corrida/`): no ecrã inicial, **Ligar sincronização**
   com o mesmo endereço e código. O plano, os registos e as corridas aparecem.

## Notas
- A app sincroniza sozinha ao abrir, ao voltar a ela e depois de cada alteração.
- Se os dois aparelhos mudarem coisas ao mesmo tempo, a app junta tudo (o mais recente ganha;
  o que apagares não volta a aparecer).
- Se usares outro endereço para o site, cria no Worker uma variável `ALLOWED_ORIGIN` com esse endereço.
- Para testar no PC sem Cloudflare: `node server/dev.mjs` (servidor local de teste).
