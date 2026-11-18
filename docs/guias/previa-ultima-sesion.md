# 1. Token del agente para el pipeline (tenéis que tener un plan Pro o Max) y la app de Claude
claude setup-token                      # copia el token que imprime
gh secret set CLAUDE_CODE_OAUTH_TOKEN   # pégalo cuando lo pida
# En Claude Code: /install-github-app  → elige tu repositorio

# 2. Sentry: crea una cuenta gratuita en sentry.io y crea un proyecto Node.js → Express. Apunta el DSN que te aparece cuando entras al projecto y en la sección Get Started with Sentry Issues busca el paso dos Configure SDK.

# 3. Railway: entorno staging con su propia base de datos y volumen (recuerda que tenéis que tener instalado el CLI de railway de la anterior sesión)
railway environment new staging --duplicate production
railway environment staging
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))" | railway variable set JWT_SECRET --stdin --service api --environment staging --skip-deploys
railway domain --service api            # apunta la URL de staging
# Para cada entorno (staging y production), su DSN y su propio METRICS_TOKEN (32+ caracteres):
railway variable set SENTRY_DSN=https://TU-DSN SENTRY_ENVIRONMENT=staging METRICS_TOKEN=TOKEN_STAGING --service api --environment staging --skip-deploys
railway variable set SENTRY_DSN=https://TU-DSN SENTRY_ENVIRONMENT=production METRICS_TOKEN=TOKEN_PROD --service api --environment production --skip-deploys
# En el panel: Project Settings → Tokens → un token de proyecto para staging y otro para production.

# 4. GitHub: un entorno por entorno de Railway
for E in staging production; do gh api -X PUT "repos/{owner}/{repo}/environments/$E" > /dev/null; done
gh secret set RAILWAY_TOKEN --env staging          # token de staging
gh secret set RAILWAY_TOKEN --env production       # token de production
gh variable set RAILWAY_SERVICE --env staging --body api
gh variable set RAILWAY_SERVICE --env production --body api
gh variable set APP_URL --env staging --body https://TU-URL-DE-STAGING.up.railway.app
gh variable set APP_URL --env production --body https://TU-URL-DE-PRODUCCION.up.railway.app
# Settings → Environments → staging: Deployment branches → solo main.
# Settings → Environments → production: Required reviewers (tú) y Deployment tags → v*.
