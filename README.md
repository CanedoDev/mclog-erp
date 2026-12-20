# MCLog ERP

Demonstração de um sistema de gestão para uma operação de transporte e consultoria logística. Reúne clientes, propostas, viagens, frota, estoque sob custódia e financeiro no mesmo aplicativo.

## Como o projeto foi feito

**Enzo Canedo** conduziu a engenharia de requisitos, definiu as regras de negócio, escolheu a arquitetura e as tecnologias e orquestrou agentes de IA para o desenvolvimento e a cibersegurança do projeto.

## Instalação

Instale [Node.js 24 LTS](https://nodejs.org/) e [PostgreSQL 18](https://www.postgresql.org/download/). No PostgreSQL, o projeto precisa dos utilitários `initdb`, `pg_ctl` e `psql`. O setup cria o próprio banco. No Windows, o caminho padrão da instalação do PostgreSQL 18 é detectado. Se você usou outro caminho, configure `MCLOG_PG_BIN` com a pasta `bin` no terminal antes de continuar.

Abra um terminal na pasta do projeto, em um disco local. Em pastas sincronizadas ou virtuais, a instalação de dependências e os arquivos do PostgreSQL podem falhar. Execute como usuário comum.

```sh
npm install
npm run setup
npm run dev
```

1. Abra [http://127.0.0.1:58912](http://127.0.0.1:58912) no navegador.
2. Use o usuário **`test`** e a senha **`123456`**. A conta aparece como **Test User** e tem acesso administrativo aos dados fictícios.
3. Pressione **Ctrl+C** no terminal para encerrar. Se necessário, `npm run stop` encerra o PostgreSQL desta cópia.

O primeiro comando baixa as dependências do projeto. O setup gera as credenciais da instalação, aplica as migrações, cria a conta e os cadastros de exemplo e prepara a interface. Pode ser executado de novo para aplicar migrações e atualizar a interface. O banco e suas configurações ficam em `.runtime/`, dentro desta pasta. As portas locais são `58912` para a aplicação e `55449` para o banco. O usuário e a senha acima servem apenas para esta demonstração local.

Se uma porta já estiver ocupada, escolha duas portas livres. No PowerShell, por exemplo, use `$env:MCLOG_APP_PORT = '58913'` e `$env:MCLOG_PG_PORT = '55450'` antes de executar o setup. Use os mesmos valores em `setup`, `dev`, `test:integration` e `stop` e abra a porta da aplicação escolhida no navegador.

## O que experimentar

- **Clientes e CRM**. Abra um cliente fictício, acompanhe oportunidades no Kanban, monte propostas e veja os serviços vinculados. Os projetos de consultoria têm acompanhamento próprio.
- **Operação**. Cadastre veículo e motorista na Frota, crie uma ordem de transporte e aloque a carga em uma viagem. A Custódia registra estoque e movimentações.
- **Financeiro**. Abra as contas de exemplo, crie um título a pagar ou a receber e acompanhe as baixas.
- **Colaboradores e gestão**. Cadastre colaboradores, consulte o histórico de ações e explore os indicadores e relatórios gerenciais. Alguns módulos começam vazios para demonstrar o fluxo de cadastro.

A aplicação e o banco rodam localmente. Na tela de rotas, mapas e cálculos de trajetos usam serviços públicos e precisam de internet. Links de mapas abrem o mapa público quando clicados. O resumo do trajeto pode ser copiado pelo navegador. Use dados fictícios também nesses fluxos.

## Arquitetura e testes

O navegador abre a interface em React, compilada pelo Vite e servida pela mesma aplicação Express que fornece a API em `/api/v1`. O Prisma aplica as migrações e acessa o PostgreSQL. O backend mantém a sessão no banco, verifica o papel do usuário e separa os registros por organização.

```sh
npm run lint
npm run test:unit
npm run test:http
npm run test:integration
```

A suíte de integração cria outro banco dentro da mesma instalação local, sem carregar os cadastros da demonstração. O comando de testes unitários já inclui a suíte HTTP. Para recompilar a interface depois de editar o código, execute `npm run build`.

## Licença

[MIT](LICENSE) © 2026 Enzo Canedo.
