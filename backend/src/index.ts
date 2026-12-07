import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import * as db from './db/db';
import { runMigrations } from './db/migrations';
import { seedDemoData } from './db/seed';
import { requireRole, requireRoleOrCheckoutToken, optionalStaffSession } from './middleware/auth';
import { signSupabaseToken } from './utils/token';
import {
  getDashboard,
  getUsers,
  getOpportunities,
  createOpportunity,
  attachEvidence,
  approveOpportunity,
  getProducts,
  createProduct,
  updateProduct,
  getOffers,
  createOffer,
  updateOffer,
  getCreatives,
  createCreative,
  getExperiments,
  createExperiment,
  registerPerformance,
  authorizeCapital,
  getDecisions,
  createDecision,
  getAuditLogs,
  clearDemo,
  createResearchSession,
  createResearchTask,
  getScoreModels,
  overrideOpportunityScore,
  getOpportunityRanking,
  getOpportunityHistory,
  reviewOpportunity,
  decideOpportunity,
  analyzeOpportunity,
  getPublicOffer,
  getPublicCollection,
  createCustomer,
  getCustomers,
  createOrder,
  getOrders,
  getOrderById,
  checkoutPix,
  checkoutCard,
  reconcilePayment,
  getPaymentById,
  webhookAsaas,
  reconcileAndFinalizePayment,
  retryFailedWebhookEvent,
  getDeliveryTokens,
  downloadDelivery,
  createDigitalAsset,
  getDigitalAssets,
  updateDigitalAsset,
  linkOfferDigitalAsset,
  getOfferDigitalAssets,
  unlinkOfferDigitalAsset,
  getMe,
  getMetaConnectionStatus,
  validateMetaConnection,
  getMetaAdAccounts,
  getMetaCampaigns,
  getMetaAdSets,
  getMetaAds,
  getMetaInsights,
  syncMetaData,
  getExecutiveDashboard,
  getExecutiveDaily,
  getFinancialDashboard,
  getAttributionAnalytics,
  migrateDestinationUrl,
  validatePaymentConnection,
  testStorageSign,
  testInsightsProbe,
  uploadStorageAsset,
  reissueOrderDelivery,
  requestOrderRecovery,
  claimOrderRecovery,
  getCreativePerformance,
  getDemographicsAnalytics,
  syncDemographicsData,
  getOfferUnitEconomics,
  getOfferBump,
  saveOfferBump,
  updateOfferUnitEconomics,
  getBusinessCostSettings,
  updateBusinessCostSettings
} from './controllers/api';
import { startCapiRetryJob } from './services/meta/capiRetryJob';

import {
  getMarketDiscoveryProbe,
  searchMarketDiscoveryAds,
  getMarketDiscoveryClusters,
  getMarketDiscoveryAdById,
  getMarketDiscoveryTestQueue,
  addToMarketDiscoveryTestQueue,
  removeFromMarketDiscoveryTestQueue,
  ingestOperatorLiveAd,
  getLiveIngestedAds,
  resolveSourceUrlOrId,
  probeLandingPage
} from './controllers/marketDiscoveryController';

import { recordFunnelEvent, getFunnelEventsSummary } from './controllers/telemetryController';
import {
  listFactoryCreatives,
  importFactoryBatch,
  updateFactoryClaim,
  reviewFactoryCreative,
  reviseFactoryCreative,
  changeFactoryCreativeOffer,
  linkFactoryCreativeAd,
  attachFactoryCreativeFile, fetchFactoryCreativeMetaVideo,
  addFactoryCreativeClaim,
  listProductClaims,
  createProductClaim,
  attachFactoryBatchAssets,
  listFactoryAdjustments,
  retryFactoryAdjustment,
  automationGetAdjustment,
  automationReportAdjustment,
  automationDeliverAdjustment,
  enqueueFactoryAdjustment,
  listCreativeTrash,
  deleteFactoryCreative,
  restoreFactoryCreative
} from './controllers/creativeFactoryController';
import { listAdAlerts, acknowledgeAdAlert, evaluateAdAlerts, getAlertCenter, markAlertsRead, setAlertInProgress, dismissAlert } from './controllers/adAlertController';
import { getCampaignBase, startMetaBackfill, getMetaBackfillStatus } from './controllers/campaignIntelligenceController';
import { getShortlist, sendShortlist } from './controllers/shortlistController';
import { getResearchCriteria, createResearchCriteriaDraft, validateResearchCriteria } from './controllers/researchController';
import { probeMarketEu, listMarketNiches, createMarketNiche, updateMarketNiche, listNicheAds, collectMarketEu, startMarketEuScheduler } from './controllers/marketEuController';
import { listBrands, createBrand, updateBrand, recordBrandAsset, assignBrandProduct, provisionBrandPixel, verifyBrandAssets, setBrandPixelRouting } from './controllers/brandController';
import { listAiOpportunities, createAiOpportunity, dispatchAiOpportunity, decideAiOpportunity, automationGetOpportunity, automationOpportunityStatus, automationOpportunityEvaluation, automationOpportunityPlan, automationOpportunityValidation, overrideAiValidation } from './controllers/aiTeamController';
import { getMetaControlStatus, getMetaLiveAudit, setMetaEntityStatus, setMetaEntityDailyBudget, setMetaEntityName, setMetaAdSetEndTime } from './controllers/metaControlController';
import { getDecisionEvents } from './controllers/decisionEventsController';
import { purgeDecisionEventPii } from './db/decisionEvents';
import { listLaunchPlans, getLaunchPlan, createLaunchPlan, createLaunchPlanOnMeta, answerLaunchPlan, addGeneratedVideoAd } from './controllers/launchPlanController';
import { createOrchestrationSession, getOrchestrationSessionById } from './controllers/orchestrationController';
import { MetaSchedulerService } from './services/meta/metaSchedulerService';

import { securityHeaders } from './middleware/securityHeaders';
import { configureCors } from './middleware/cors';
import { requestIdMiddleware } from './middleware/requestId';
import { structuredLogger } from './middleware/logging';
import {
  generalRateLimiter,
  authRateLimiter,
  checkoutRateLimiter,
  orderStatusRateLimiter,
  deliveryRateLimiter,
  webhookRateLimiter,
  whatsappWebhookRateLimiter,
  recoveryRequestRateLimiter
} from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { setupGracefulShutdown, registerShutdownHook } from './utils/shutdown';
import { validateProductionEnvironment } from './utils/envValidation';
import { listMethodCases, getMethodCase, createMethodCase, updateMethodCase, updateMethodStage, createMethodHypothesis, updateMethodHypothesis, linkCreativeHypothesis, importMethodExternalAd, decideMethodCreative, createMethodLearning, hypothesisFromLearning } from './controllers/methodController';
import { getPlanGuard, setPlanSpendCap, runGuardNow, automationRunGuard } from './controllers/experimentGuardController';
import { startExperimentGuardScheduler } from './services/experiments/experimentGuardService';
import { startPaymentSweepScheduler } from './services/paymentSweepService';
import { getSales, postSalesAccessLink, postSalesResendAccess, postSalesCheckPayment } from './controllers/salesController';
import {
  getWhatsAppNumbers, postWhatsAppNumber, patchWhatsAppNumber, postWhatsAppConnect, getWhatsAppNumberStatus, postWhatsAppSwap,
  deleteWhatsAppNumber, getWhatsAppConversations, getWhatsAppMessages, postWhatsAppMessage, postWhatsAppConversationMode, postWhatsAppWebhook,
  getWhatsAppConditions, putWhatsAppConditions, getWhatsAppConditionHistory, setWhatsAppInboundHandler, getWhatsAppResults, getWhatsAppServerCheck,
  postPublicWhatsAppRef, getCloudAccounts, postCloudAccount, patchCloudAccount, deleteCloudAccountRoute, postCloudAccountCheck, postCloudNumber, postCloudNumberRegister,
  getCloudWebhook, postCloudWebhook, getWhatsAppRecovery, postWhatsAppRecoverySend
} from './controllers/whatsappController';
import { startRecoveryScheduler } from './services/whatsapp/paymentRecovery';
import { attendantInboundHandler } from './services/whatsapp/attendant';
import { postKiwifyWebhook, importKiwifySale } from './controllers/kiwifyController';

// NORQVA-0046 etapa 3: atendente automático (fora dos testes; nos testes ele é chamado direto)
if (process.env.NODE_ENV !== 'test') setWhatsAppInboundHandler(attendantInboundHandler);
import { purgeOldWhatsAppMessages, webhookSecretMatches } from './services/whatsapp/whatsappService';
import { listCampaigns, getCampaign, getCampaignCreativeOptions, getOfferCreativeOptions, fillCampaign, saveCampaignFields, chooseCampaignCreative, resetCampaign, createCampaignFromOffer, replaceCampaignAdOnMeta, getCampaignEconomics, getCampaignHistory, getCampaignNightPause, saveCampaignNightPause, listExternalNightPause, addExternalNightPause, updateExternalNightPause, removeExternalNightPause } from './controllers/campaignController';
import { startNightPauseScheduler } from './services/campaigns/nightPauseService';
import { requireOperatorToken, getOperatorMandate, getOperatorReport, postOperatorStatus, postOperatorBudget, getMandate, postMandate, putMandateCampaigns, putMandateLimits, postMandateEnd, postMandateCheck, getMandateActions } from './controllers/operatorController';
import { startMandateBrakeScheduler } from './services/operator/mandateService';
import { createRateLimiter } from './middleware/rateLimiter';
import { getAccountCredit } from './controllers/accountCreditController';
import { getAdPreview } from './controllers/adPreviewController';
import { createMetaChange, listMetaChanges, approveMetaChange, rejectMetaChange, cancelMetaChange, verifyMetaChange } from './controllers/metaChangeController';
import { getTeam, inviteTeamMember, resendTeamInvite, updateTeamMember, deactivateTeamMember, reactivateTeamMember } from './controllers/teamController';
import { getHiddenProducts, promoteHiddenProduct, getCatalogTrash, deleteOfferToTrash, restoreOfferFromTrash, deleteProductToTrash, restoreProductFromTrash } from './controllers/catalogVisibilityController';
import {
  referencesFlag, screenshotsBody, getReferencesStatus, postReferenceFromUrl, postReferenceFromScreenshots,
  listReferences, getReference, deleteReference, restoreReference
} from './controllers/creativeReferenceController';
import {
  postGenerate, listGeneratedPages, getGeneratedPage, patchGeneratedSection, regenerateGeneratedSection, patchGeneratedAd,
  regenerateGeneratedAd, approveGeneratedPage, publishGeneratedPage, unpublishGeneratedPage, deleteGeneratedPage,
  restoreGeneratedPage, getPublicGeneratedPage
} from './controllers/generationController';
import { getGeneratedCampaign, postGeneratedCampaign } from './controllers/generatedCampaignController';
import {
  videoFactoryFlag, getVideoFactoryCatalog, listVideoProductions, postVideoProduction, getVideoProduction, putVideoScript,
  approveVideoProduction, regenerateVideoScene, chooseVideoTake, assembleVideoProduction, useVideoInAd
} from './controllers/videoFactoryController';
import { pdfBody, getOfferDeliveryFiles, createOfferDeliveryFile, addOfferDeliveryFile, replaceDeliveryFile, restoreDeliveryFileVersion, getDeliveryFileCheckLink } from './controllers/deliveryFilesController';

dotenv.config();

// Fail fast if essential production/staging environment variables are missing
validateProductionEnvironment();

// Abort if production is loaded with simulated auth mode
const authMode = process.env.AUTH_MODE || 'demo';
if (process.env.NODE_ENV === 'production' && authMode === 'demo') {
  console.error('[FATAL ERROR]: Cannot launch application in production with AUTH_MODE=demo. Exiting.');
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 5000;

// Trust Proxy Configuration (environment-aware for reverse proxy/load balancers)
if (process.env.TRUST_PROXY) {
  const tp = process.env.TRUST_PROXY;
  app.set('trust proxy', tp === 'true' ? true : tp === 'false' ? false : Number(tp) || tp);
} else {
  app.set('trust proxy', false);
}

// 1. Core Security & Observability Middlewares
app.use(securityHeaders());
app.use(configureCors());
app.use(requestIdMiddleware());
app.use(structuredLogger());
// NORQVA-0079: o webhook oficial da Meta confere a assinatura sobre o corpo ORIGINAL; guarda só nessa rota
// NORQVA-0152: o webhook da Evolution traz o arquivo do áudio (e de fotos e vídeos) em base64: limite próprio.
// O corpo grande só é aceito no endereço do webhook (segredo conferido depois); o resto segue com 1 MB.
const whatsappWebhookJson = express.json({ limit: '40mb' });
app.use((req, res, next) => {
  const m = String(req.originalUrl || req.url || '').match(/^\/api\/whatsapp\/webhook\/([^/?#]+)\/([^/?#]+)/);
  if (!m) return next();
  // só quem tem o endereço certo (número + segredo) manda corpo grande; o resto cai no limite de 1 MB
  webhookSecretMatches(req.app.get('db'), m[1], m[2])
    .then(ok => (ok ? whatsappWebhookJson(req, res, next) : next()))
    .catch(() => next());
});
app.use(express.json({
  limit: '1mb',
  verify: (req: any, _res, buf) => {
    const url = String(req.originalUrl || req.url || '');
    // NORQVA-0110: a Kiwify assina o corpo ORIGINAL (HMAC-SHA1) também
    if (url.startsWith('/api/whatsapp/cloud/webhook/') || url.startsWith('/api/webhooks/kiwify')) req.rawBody = Buffer.from(buf);
  }
}));

// Initialize DB Pool
const pool = db.initializeDB();
app.set('db', pool);

// 2. Liveness & Readiness Endpoints (outside rate limits)
app.get('/health', (_req, res) => {
  return res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/ready', async (_req, res) => {
  try {
    const currentPool = app.get('db') || pool;
    await currentPool.query('SELECT 1');
    return res.status(200).json({ status: 'ready', database: 'connected' });
  } catch (err) {
    return res.status(503).json({ status: 'unready', database: 'disconnected' });
  }
});

// 3. Apply Tiered Rate Limiters to API routes
// NORQVA-0046: o webhook do WhatsApp tem limite próprio (muitas mensagens vêm do mesmo servidor)
app.use('/api/', (req, res, next) => (req.path.startsWith('/whatsapp/webhook/') || req.path.startsWith('/whatsapp/cloud/webhook/') ? next() : generalRateLimiter(req, res, next)));

// 4. Auth REST Endpoints (Supabase Auth emulation - DEMO/TEST ONLY)
app.post('/api/auth/login', authRateLimiter, async (req, res) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const authMode = process.env.AUTH_MODE || 'demo';

  if (isProduction || authMode === 'real') {
    return res.status(403).json({
      error: 'Mock login is disabled in production/real mode. Please authenticate directly with Supabase Auth.'
    });
  }

  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email e senha são obrigatórios.' });
  }

  // Emulation: accept password for seeded active profiles in demo/test mode only
  if (password !== 'norqva123') {
    return res.status(401).json({ error: 'Credenciais inválidas.' });
  }

  try {
    const userQuery = await pool.query(
      'SELECT id, auth_user_id, name, email, role, status FROM users WHERE email = $1',
      [email]
    );

    if (userQuery.rows.length === 0) {
      return res.status(401).json({ error: 'Usuário não encontrado.' });
    }

    const user = userQuery.rows[0];

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Usuário inativo no sistema.' });
    }

    // Sign JWT Token
    const token = signSupabaseToken({
      sub: user.auth_user_id,
      email: user.email,
      role: user.role
    });

    return res.status(200).json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (err) {
    console.error('Login routing error:', err);
    return res.status(500).json({ error: 'Erro interno no servidor ao autenticar.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  // Stateless token logout
  return res.status(200).json({ message: 'Sessão encerrada com sucesso.' });
});

// 2. Register REST Routes (Sync mounting, so tests can see them immediately)
app.get('/api/dashboard', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getDashboard);
app.get('/api/executive/dashboard', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getExecutiveDashboard);
app.get('/api/financial/dashboard', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getFinancialDashboard);
// NORQVA-0082: números por dia (só leitura) para o gráfico da Visão Geral; mesmos perfis do painel
app.get('/api/executive/daily', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getExecutiveDaily);
app.get('/api/analytics/attribution', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getAttributionAnalytics);
app.get('/api/users', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getUsers);
app.get('/api/me', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getMe);
// NORQVA-0092: gestão da Equipe (só ADMIN; travas em services/team/teamService.ts)
app.get('/api/team', requireRole(['ADMIN']), getTeam);
app.post('/api/team/invite', requireRole(['ADMIN']), inviteTeamMember);
app.post('/api/team/:id/resend-invite', requireRole(['ADMIN']), resendTeamInvite);
app.patch('/api/team/:id', requireRole(['ADMIN']), updateTeamMember);
app.post('/api/team/:id/deactivate', requireRole(['ADMIN']), deactivateTeamMember);
app.post('/api/team/:id/reactivate', requireRole(['ADMIN']), reactivateTeamMember);

app.get('/api/opportunities', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOpportunities);
app.post('/api/opportunities', requireRole(['INTELLIGENCE', 'ADMIN']), createOpportunity);
app.post('/api/opportunities/:id/evidence', requireRole(['INTELLIGENCE', 'ADMIN']), attachEvidence);
app.post('/api/opportunities/:id/approve', requireRole(['INTELLIGENCE', 'ADMIN']), approveOpportunity);

// Sprint 2 Intelligence Engine Endpoints
app.post('/api/research-sessions', requireRole(['INTELLIGENCE', 'ADMIN']), createResearchSession);
app.post('/api/research-tasks', requireRole(['INTELLIGENCE', 'ADMIN']), createResearchTask);
app.get('/api/score-models', requireRole(['ADMIN']), getScoreModels);
app.post('/api/opportunities/:id/override', requireRole(['ADMIN']), overrideOpportunityScore);
app.get('/api/opportunities/ranking', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOpportunityRanking);
app.get('/api/opportunities/:id/history', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOpportunityHistory);
app.post('/api/opportunities/:id/review', requireRole(['INTELLIGENCE', 'ADMIN']), reviewOpportunity);
app.post('/api/opportunities/:id/decide', requireRole(['ADMIN']), decideOpportunity);
app.post('/api/opportunities/:id/analyze', requireRole(['INTELLIGENCE', 'ADMIN']), analyzeOpportunity);

app.get('/api/products', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getProducts);
app.post('/api/products', requireRole(['PRODUCT', 'ADMIN']), createProduct);
// NORQVA-0034: produtos da conta real que ficaram fora da lista (procedência UNKNOWN)
app.get('/api/products/hidden', requireRole(['ADMIN']), getHiddenProducts);
app.post('/api/products/:id/bring-to-list', requireRole(['ADMIN']), promoteHiddenProduct);
// NORQVA-0057: lixeira (excluir e restaurar produto e oferta, com o código digitado)
app.get('/api/catalog/trash', requireRole(['ADMIN']), getCatalogTrash);
app.post('/api/products/:id/delete', requireRole(['ADMIN']), deleteProductToTrash);
app.post('/api/products/:id/restore', requireRole(['ADMIN']), restoreProductFromTrash);
app.post('/api/offers/:id/delete', requireRole(['ADMIN']), deleteOfferToTrash);
app.post('/api/offers/:id/restore', requireRole(['ADMIN']), restoreOfferFromTrash);
app.put('/api/products/:id', requireRole(['PRODUCT', 'ADMIN']), updateProduct);

app.get('/api/offers', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOffers);
app.post('/api/offers', requireRole(['PRODUCT', 'ADMIN']), createOffer);
app.put('/api/offers/:id', requireRole(['PRODUCT', 'ADMIN']), updateOffer);
app.get('/api/offers/:id/unit-economics', requireRole(['ADMIN']), getOfferUnitEconomics);
app.put('/api/offers/:id/unit-economics', requireRole(['ADMIN']), updateOfferUnitEconomics);
// NORQVA-0032: adicional na hora do Pix
app.get('/api/offers/:id/bump', requireRole(['ADMIN']), getOfferBump);
app.put('/api/offers/:id/bump', requireRole(['ADMIN']), saveOfferBump);

app.get('/api/settings/business-costs', requireRole(['ADMIN']), getBusinessCostSettings);
app.put('/api/settings/business-costs', requireRole(['ADMIN']), updateBusinessCostSettings);

app.get('/api/creatives', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getCreatives);
app.post('/api/creatives', requireRole(['CREATIVE', 'ADMIN']), createCreative);

app.get('/api/experiments', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getExperiments);
app.post('/api/experiments', requireRole(['PERFORMANCE', 'ADMIN']), createExperiment);
app.post('/api/experiments/:id/performance', requireRole(['PERFORMANCE', 'ADMIN']), registerPerformance);

app.post('/api/experiments/:id/capital', requireRole(['ADMIN']), authorizeCapital);

app.get('/api/decisions', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getDecisions);
app.post('/api/decisions', requireRole(['ADMIN']), createDecision);

app.get('/api/audit', requireRole(['ADMIN']), getAuditLogs);
app.post('/api/config/clear-demo', requireRole(['ADMIN']), clearDemo);

// Customers and Checkout endpoints (Sprint 2.5B & Public Commerce V1)
app.get('/api/public/offers/:humanId', orderStatusRateLimiter, getPublicOffer);
app.get('/api/public/collection', orderStatusRateLimiter, getPublicCollection);
// NORQVA-0116: página gerada e publicada (/v/:slug no site do comprador)
app.get('/api/public/generated-pages/:slug', orderStatusRateLimiter, getPublicGeneratedPage);
app.post('/api/public/telemetry/events', generalRateLimiter, recordFunnelEvent);
// NORQVA-0054: página → WhatsApp com código de origem
app.post('/api/public/whatsapp/ref', checkoutRateLimiter, postPublicWhatsAppRef);
app.get('/api/admin/telemetry/funnel-summary', requireRole(['ADMIN', 'INTELLIGENCE', 'PERFORMANCE', 'OPERATIONS']), getFunnelEventsSummary);
// NORQVA-0164: público (checkout) sem alterar cadastro existente; equipe validada no backend pode corrigir
app.post('/api/customers', checkoutRateLimiter, optionalStaffSession(['ADMIN', 'OPERATIONS']), createCustomer);
app.get('/api/customers', requireRole(['ADMIN', 'OPERATIONS', 'PERFORMANCE', 'INTELLIGENCE']), getCustomers);
app.post('/api/checkout', checkoutRateLimiter, createOrder);
app.get('/api/orders', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOrders);
app.get('/api/orders/:id', orderStatusRateLimiter, requireRoleOrCheckoutToken(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getOrderById);

// Sprint 2.5C Payment & Pix endpoints
app.post('/api/checkout/orders/:orderId/pix', checkoutRateLimiter, checkoutPix);
app.post('/api/checkout/orders/:orderId/card', checkoutRateLimiter, checkoutCard);
app.post('/api/payments/:id/reconcile', requireRole(['ADMIN', 'OPERATIONS']), reconcilePayment);
app.get('/api/payments/:id', requireRole(['ADMIN', 'OPERATIONS']), getPaymentById);

// Sprint 2.5D Webhook & Digital Deliveries endpoints
app.post('/api/webhooks/asaas', webhookRateLimiter, webhookAsaas);
// NORQVA-0110 (contrato aprovado 21/10/2026 20h52): vendas da Kiwify. Corpo que não veio como JSON fica bruto para a assinatura.
app.post('/api/webhooks/kiwify', webhookRateLimiter, express.raw({ type: (r: any) => !r._body, limit: '1mb' }), postKiwifyWebhook);
// NORQVA-0046: WhatsApp (contrato aprovado 10/10/2026 19h38). Números: ADMIN. Conversas: ADMIN e OPERATIONS.
app.post('/api/whatsapp/webhook/:numberId/:secret', whatsappWebhookRateLimiter, postWhatsAppWebhook);
app.get('/api/whatsapp/numbers', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppNumbers);
app.post('/api/whatsapp/numbers', requireRole(['ADMIN']), postWhatsAppNumber);
app.patch('/api/whatsapp/numbers/:id', requireRole(['ADMIN']), patchWhatsAppNumber);
app.post('/api/whatsapp/numbers/:id/connect', requireRole(['ADMIN']), postWhatsAppConnect);
app.get('/api/whatsapp/numbers/:id/status', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppNumberStatus);
app.post('/api/whatsapp/numbers/:id/swap', requireRole(['ADMIN']), postWhatsAppSwap);
app.delete('/api/whatsapp/numbers/:id', requireRole(['ADMIN']), deleteWhatsAppNumber);
app.get('/api/whatsapp/conversations', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppConversations);
app.get('/api/whatsapp/conversations/:id/messages', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppMessages);
app.post('/api/whatsapp/conversations/:id/messages', requireRole(['ADMIN', 'OPERATIONS']), postWhatsAppMessage);
app.post('/api/whatsapp/conversations/:id/mode', requireRole(['ADMIN', 'OPERATIONS']), postWhatsAppConversationMode);
app.get('/api/whatsapp/conditions', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppConditions);
app.put('/api/whatsapp/conditions', requireRole(['ADMIN']), putWhatsAppConditions);
app.get('/api/whatsapp/conditions/history', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppConditionHistory);
app.get('/api/whatsapp/results', requireRole(['ADMIN', 'OPERATIONS']), getWhatsAppResults);
app.get('/api/whatsapp/server-check', requireRole(['ADMIN']), getWhatsAppServerCheck);
// NORQVA-0125 (contrato aprovado 24/10/2026 23h53): WhatsApp para quem não concluiu o pagamento. Só ADMIN.
app.get('/api/whatsapp/recovery', requireRole(['ADMIN']), getWhatsAppRecovery);
app.post('/api/whatsapp/recovery/send', requireRole(['ADMIN']), postWhatsAppRecoverySend);
// NORQVA-0079 (contrato aprovado 15/10/2026 23h27): WhatsApp oficial. Contas e números: ADMIN. Ver contas: ADMIN e OPERATIONS.
app.get('/api/whatsapp/cloud/webhook/:accountId', whatsappWebhookRateLimiter, getCloudWebhook);
app.post('/api/whatsapp/cloud/webhook/:accountId', whatsappWebhookRateLimiter, postCloudWebhook);
app.get('/api/whatsapp/cloud/accounts', requireRole(['ADMIN', 'OPERATIONS']), getCloudAccounts);
app.post('/api/whatsapp/cloud/accounts', requireRole(['ADMIN']), postCloudAccount);
app.patch('/api/whatsapp/cloud/accounts/:id', requireRole(['ADMIN']), patchCloudAccount);
app.delete('/api/whatsapp/cloud/accounts/:id', requireRole(['ADMIN']), deleteCloudAccountRoute);
app.post('/api/whatsapp/cloud/accounts/:id/check', requireRole(['ADMIN']), postCloudAccountCheck);
app.post('/api/whatsapp/cloud/numbers', requireRole(['ADMIN']), postCloudNumber);
app.post('/api/whatsapp/cloud/numbers/:id/register', requireRole(['ADMIN']), postCloudNumberRegister);
app.get('/api/checkout/orders/:orderId/delivery-tokens', deliveryRateLimiter, getDeliveryTokens);
app.get('/api/delivery/:token', deliveryRateLimiter, downloadDelivery);

// Customer Out-of-Band Paid Order Recovery (Durable Recovery V1)
app.post('/api/checkout/recovery/request', recoveryRequestRateLimiter, requestOrderRecovery);
app.get('/api/checkout/recovery/:token', orderStatusRateLimiter, claimOrderRecovery);

// Digital Assets Administration endpoints
app.post('/api/digital-assets', requireRole(['ADMIN']), createDigitalAsset);
app.get('/api/digital-assets', requireRole(['ADMIN', 'OPERATIONS']), getDigitalAssets);
app.put('/api/digital-assets/:id', requireRole(['ADMIN']), updateDigitalAsset);
app.post('/api/offers/:id/digital-assets', requireRole(['ADMIN']), linkOfferDigitalAsset);
app.get('/api/offers/:id/digital-assets', requireRole(['ADMIN', 'OPERATIONS', 'PRODUCT', 'INTELLIGENCE']), getOfferDigitalAssets);
app.delete('/api/offers/:id/digital-assets/:assetId', requireRole(['ADMIN']), unlinkOfferDigitalAsset);
// NORQVA-0033: PDF entregue ao comprador, trocado pela tela (cópia de segurança antes de trocar)
app.get('/api/offers/:id/delivery-files', requireRole(['ADMIN']), getOfferDeliveryFiles);
app.post('/api/offers/:id/delivery-files', requireRole(['ADMIN']), pdfBody, createOfferDeliveryFile);
app.post('/api/offers/:id/delivery-files/extra', requireRole(['ADMIN']), pdfBody, addOfferDeliveryFile);
app.put('/api/digital-assets/:id/file', requireRole(['ADMIN']), pdfBody, replaceDeliveryFile);
app.post('/api/digital-assets/:id/versions/:versionId/restore', requireRole(['ADMIN']), restoreDeliveryFileVersion);
app.get('/api/digital-assets/:id/check-link', requireRole(['ADMIN']), getDeliveryFileCheckLink);

// Payment Core Diagnostics (Admin Read-Only)
app.get('/api/admin/payments/validate-connection', requireRole(['ADMIN']), validatePaymentConnection);
app.get('/api/admin/storage/test-sign', requireRole(['ADMIN']), testStorageSign);
app.post('/api/admin/storage/upload', requireRole(['ADMIN']), uploadStorageAsset);
app.post('/api/admin/orders/:orderId/reissue-delivery', requireRole(['ADMIN']), reissueOrderDelivery);
app.post('/api/admin/external-sales/kiwify', requireRole(['ADMIN']), importKiwifySale);
// NORQVA-0026: tela Vendas
app.get('/api/sales/orders', requireRole(['ADMIN', 'OPERATIONS', 'PERFORMANCE', 'INTELLIGENCE']), getSales);
app.post('/api/sales/orders/:id/access-link', requireRole(['ADMIN']), postSalesAccessLink);
app.post('/api/sales/orders/:id/resend-access', requireRole(['ADMIN']), postSalesResendAccess);
app.post('/api/sales/orders/:id/check-payment', requireRole(['ADMIN']), postSalesCheckPayment);
app.get('/api/admin/meta/test-insights-probe', requireRole(['ADMIN']), testInsightsProbe);

// Meta Acquisition Core (Phase A - Read-Only Ingestion)
app.get('/api/meta/connection/status', requireRole(['ADMIN']), getMetaConnectionStatus);
app.post('/api/meta/connection/validate', requireRole(['ADMIN']), validateMetaConnection);
app.get('/api/meta/ad-accounts', requireRole(['ADMIN']), getMetaAdAccounts);
// Painel de créditos da conta Meta (somente leitura; não altera spend_cap)
app.get('/api/meta/account-credit', requireRole(['ADMIN']), getAccountCredit);
app.get('/api/meta/campaigns', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getMetaCampaigns);
app.get('/api/meta/adsets', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getMetaAdSets);
app.get('/api/meta/ads', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getMetaAds);
app.get('/api/meta/insights', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getMetaInsights);
app.post('/api/meta/sync', requireRole(['ADMIN']), syncMetaData);
// NORQVA-0094: rota antiga desligada. Alterava anúncio na Meta sem a chave META_MUTATION_ENABLED, sem conferência
// de credencial, sem registro de decisão e com IDs fixos. Para trocar link de anúncio: "Editar anúncio na Meta" (NORQVA-0056).
app.post('/api/meta/migrate-destination-url', requireRole(['ADMIN']), (_req, res) =>
  res.status(410).json({ error: 'Rota desligada (NORQVA-0094). Use "Editar anúncio na Meta" na campanha.' })
);
// NORQVA-0006: campaign control (pause/activate, daily budget). ADMIN only, fail-closed.
// NORQVA-0097: Performance também vê a situação do controle (pede alterações)
app.get('/api/meta-control/status', requireRole(['ADMIN', 'PERFORMANCE']), getMetaControlStatus);
app.get('/api/meta-control/audit', requireRole(['ADMIN']), getMetaLiveAudit);
// NORQVA-0009: ad alerts
app.get('/api/alerts', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listAdAlerts);
app.post('/api/alerts/evaluate', requireRole(['ADMIN']), evaluateAdAlerts);
app.post('/api/alerts/:id/ack', requireRole(['ADMIN', 'PERFORMANCE']), acknowledgeAdAlert);
// NORQVA-0095: central de pendências
app.get('/api/alerts/center', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getAlertCenter);
app.post('/api/alerts/read', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), markAlertsRead);
app.post('/api/alerts/:id/read', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), markAlertsRead);
app.post('/api/alerts/:id/progress', requireRole(['ADMIN', 'PERFORMANCE']), setAlertInProgress);
app.post('/api/alerts/:id/dismiss', requireRole(['ADMIN', 'PERFORMANCE']), dismissAlert);
app.post('/api/meta-control/:entityType/:id/status', requireRole(['ADMIN']), setMetaEntityStatus);
app.post('/api/meta-control/:entityType/:id/budget', requireRole(['ADMIN']), setMetaEntityDailyBudget);
// NORQVA-0098: renomear (campanha, conjunto, anúncio) e data de término do conjunto
app.post('/api/meta-control/:entityType/:id/name', requireRole(['ADMIN']), setMetaEntityName);
app.post('/api/meta-control/adset/:id/end-time', requireRole(['ADMIN']), setMetaAdSetEndTime);

// NORQVA-0137 (D-0137): operador do mandato. Só o token NORQVA_OPERATOR_TOKEN, só em /api/operator/*
// (sem login de pessoa); limite de chamadas antes de conferir o token. Regras no mandateService.
const operatorRateLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 30, name: 'operator', message: 'Muitas chamadas do operador. Espere um minuto.' });
app.use('/api/operator', operatorRateLimiter, requireOperatorToken);
app.get('/api/operator/mandate', getOperatorMandate);
app.get('/api/operator/report', getOperatorReport);
app.post('/api/operator/:entityType/:id/status', postOperatorStatus);
app.post('/api/operator/:entityType/:id/budget', postOperatorBudget);
// administrador: criar/ativar, campanhas, encerrar, conferir agora e registro
app.get('/api/mandate', requireRole(['ADMIN']), getMandate);
app.post('/api/mandate', requireRole(['ADMIN']), postMandate);
app.put('/api/mandate/campaigns', requireRole(['ADMIN']), putMandateCampaigns);
app.put('/api/mandate/limits', requireRole(['ADMIN']), putMandateLimits);
app.post('/api/mandate/end', requireRole(['ADMIN']), postMandateEnd);
app.post('/api/mandate/check', requireRole(['ADMIN']), postMandateCheck);
app.get('/api/mandate/actions', requireRole(['ADMIN']), getMandateActions);
// NORQVA-0097: fichas de alteração (pedir → autorizar → enviar → confirmar relendo a Meta)
app.get('/api/meta-changes', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listMetaChanges);
app.post('/api/meta-changes', requireRole(['ADMIN', 'PERFORMANCE']), createMetaChange);
app.post('/api/meta-changes/:id/approve', requireRole(['ADMIN']), approveMetaChange);
app.post('/api/meta-changes/:id/reject', requireRole(['ADMIN']), rejectMetaChange);
app.post('/api/meta-changes/:id/cancel', requireRole(['ADMIN', 'PERFORMANCE']), cancelMetaChange);
app.post('/api/meta-changes/:id/verify', requireRole(['ADMIN', 'PERFORMANCE']), verifyMetaChange);
app.get('/api/decision-events', requireRole(['ADMIN']), getDecisionEvents);
// NORQVA-0019 (D-0010): planos de lançamento — criados PAUSADOS pelo Claude, ativados só pela resposta do operador
app.get('/api/launch-plans', requireRole(['ADMIN']), listLaunchPlans);
app.post('/api/launch-plans', requireRole(['ADMIN']), createLaunchPlan);
app.get('/api/launch-plans/:id', requireRole(['ADMIN']), getLaunchPlan);
app.post('/api/launch-plans/:id/create', requireRole(['ADMIN']), createLaunchPlanOnMeta);
app.post('/api/launch-plans/:id/answer', requireRole(['ADMIN']), answerLaunchPlan);
// H6/H7/H8 (R-0019-01): vigia do teto do experimento e limite de gastos da campanha
app.post('/api/launch-plans/guard/run', requireRole(['ADMIN']), runGuardNow);
app.get('/api/launch-plans/:id/guard', requireRole(['ADMIN']), getPlanGuard);
app.post('/api/launch-plans/:id/spend-cap', requireRole(['ADMIN']), setPlanSpendCap);
// NORQVA-0027: tela Campanhas (rascunho do plano; criar na Meta usa /api/launch-plans/:id/create)
// NORQVA-0028: leitura para os mesmos perfis que viam Meta Ads; ações só ADMIN
const CAMPAIGNS_READ = ['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS'];
app.get('/api/campaigns', requireRole(CAMPAIGNS_READ), listCampaigns);
app.post('/api/campaigns', requireRole(['ADMIN']), createCampaignFromOffer);
app.get('/api/campaigns/offer-creatives', requireRole(['ADMIN']), getOfferCreativeOptions);
app.get('/api/campaigns/:id', requireRole(CAMPAIGNS_READ), getCampaign);
app.get('/api/campaigns/:id/creative-options', requireRole(['ADMIN']), getCampaignCreativeOptions);
// NORQVA-0096: Gerenciar campanha (só leitura)
app.get('/api/campaigns/:id/economics', requireRole(CAMPAIGNS_READ), getCampaignEconomics);
app.get('/api/campaigns/:id/history', requireRole(CAMPAIGNS_READ), getCampaignHistory);
// NORQVA-0120: pausa noturna (00h–06h por padrão, horário de Brasília); salvar só muda a configuração do plano
app.get('/api/campaigns/:id/night-pause', requireRole(CAMPAIGNS_READ), getCampaignNightPause);
app.post('/api/campaigns/:id/night-pause', requireRole(['ADMIN']), saveCampaignNightPause);
// NORQVA-0122: pausa noturna das campanhas criadas fora do NORQVA (configuração; ler na Meta só para conferir)
app.get('/api/night-pause/external', requireRole(['ADMIN']), listExternalNightPause);
app.post('/api/night-pause/external', requireRole(['ADMIN']), addExternalNightPause);
app.patch('/api/night-pause/external/:id', requireRole(['ADMIN']), updateExternalNightPause);
app.delete('/api/night-pause/external/:id', requireRole(['ADMIN']), removeExternalNightPause);
app.post('/api/campaigns/:id/fill', requireRole(['ADMIN']), fillCampaign);
app.post('/api/campaigns/:id/fields', requireRole(['ADMIN']), saveCampaignFields);
app.post('/api/campaigns/:id/ads/:index/creative', requireRole(['ADMIN']), chooseCampaignCreative);
// NORQVA-0056: anúncio já criado na Meta: peça nova (destino/texto) no mesmo anúncio
app.post('/api/campaigns/:id/ads/:index/replace-on-meta', requireRole(['ADMIN']), replaceCampaignAdOnMeta);
app.post('/api/campaigns/:id/reset', requireRole(['ADMIN']), resetCampaign);
app.post('/api/automation/experiment-guard/run', automationRunGuard);
// NORQVA-0022: Método NORQVA de Campanhas (leitura + registros internos; nada na Meta)
const METHOD_READ = ['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS'];
const METHOD_WRITE = ['ADMIN', 'INTELLIGENCE'];
app.get('/api/method/cases', requireRole(METHOD_READ), listMethodCases);
app.post('/api/method/cases', requireRole(['ADMIN']), createMethodCase);
app.get('/api/method/cases/:id', requireRole(METHOD_READ), getMethodCase);
app.patch('/api/method/cases/:id', requireRole(METHOD_WRITE), updateMethodCase);
app.patch('/api/method/cases/:id/stages/:stage', requireRole(METHOD_WRITE), updateMethodStage);
app.post('/api/method/cases/:id/hypotheses', requireRole(METHOD_WRITE), createMethodHypothesis);
app.patch('/api/method/hypotheses/:id', requireRole(METHOD_WRITE), updateMethodHypothesis);
app.post('/api/method/creatives/:id/hypothesis', requireRole(METHOD_WRITE), linkCreativeHypothesis);
app.post('/api/method/cases/:id/external-ads/:adId/import', requireRole(['ADMIN']), importMethodExternalAd);
app.post('/api/method/creatives/:id/decision', requireRole(['ADMIN']), decideMethodCreative);
app.post('/api/method/learnings', requireRole(METHOD_WRITE), createMethodLearning);
app.post('/api/method/learnings/:id/hypothesis', requireRole(METHOD_WRITE), hypothesisFromLearning);

// Creative Performance Intelligence Core (Gate 17 - Correlated Ad Analytics)
app.get('/api/intelligence/creative-performance', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getCreativePerformance);
// NORQVA-0017: Base de campanhas (ranking de nichos, produtos, campanhas, conjuntos e anúncios) + importação de histórico
app.get('/api/intelligence/campaign-base', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getCampaignBase);
// NORQVA-0021 (P1): automatic shortlist (read-only) and operator-triggered send to the Time de IAs
app.get('/api/intelligence/shortlist', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getShortlist);
app.post('/api/ai-team/shortlist/send', requireRole(['ADMIN', 'INTELLIGENCE']), sendShortlist);
app.post('/api/meta/backfill', requireRole(['ADMIN']), startMetaBackfill);
app.get('/api/meta/backfill/status', requireRole(['ADMIN', 'INTELLIGENCE', 'PERFORMANCE']), getMetaBackfillStatus);
// NORQVA-0017 (fase 2): mercado europeu (Biblioteca de Anúncios, API oficial)
app.get('/api/market/eu/probe', requireRole(['ADMIN', 'INTELLIGENCE']), probeMarketEu);
app.get('/api/market/eu/niches', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE']), listMarketNiches);
app.post('/api/market/eu/niches', requireRole(['ADMIN', 'INTELLIGENCE']), createMarketNiche);
app.patch('/api/market/eu/niches/:id', requireRole(['ADMIN', 'INTELLIGENCE']), updateMarketNiche);
app.get('/api/market/eu/niches/:id/ads', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE']), listNicheAds);
app.post('/api/market/eu/collect', requireRole(['ADMIN']), collectMarketEu);

// NORQVA-0018 (fase A): marcas por nicho (D-0009)
app.get('/api/brands', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE']), listBrands);
app.post('/api/brands', requireRole(['ADMIN']), createBrand);
app.patch('/api/brands/:id', requireRole(['ADMIN']), updateBrand);
app.put('/api/brands/:id/assets/:type', requireRole(['ADMIN']), recordBrandAsset);
app.put('/api/brands/:id/products/:productId', requireRole(['ADMIN']), assignBrandProduct);
app.post('/api/brands/:id/provision/pixel', requireRole(['ADMIN']), provisionBrandPixel);
app.post('/api/brands/:id/verify', requireRole(['ADMIN']), verifyBrandAssets);
app.put('/api/brands/:id/pixel-routing', requireRole(['ADMIN']), setBrandPixelRouting);
// NORQVA-0017 (fase 3): time de IAs (oportunidade → avaliação → plano → lote na Fábrica)
// NORQVA-0029: tela Pesquisa — leitura para os mesmos perfis das telas antigas (inclui OPERATIONS)
app.get('/api/ai-team/opportunities', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listAiOpportunities);
app.get('/api/research/criteria', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getResearchCriteria);
app.post('/api/research/criteria/drafts', requireRole(['ADMIN']), createResearchCriteriaDraft);
app.post('/api/research/criteria/:version/validate', requireRole(['ADMIN']), validateResearchCriteria);
app.post('/api/ai-team/opportunities', requireRole(['ADMIN', 'INTELLIGENCE']), createAiOpportunity);
app.post('/api/ai-team/opportunities/:id/dispatch', requireRole(['ADMIN']), dispatchAiOpportunity);
app.post('/api/ai-team/opportunities/:id/decision', requireRole(['ADMIN']), decideAiOpportunity);
app.post('/api/ai-team/opportunities/:id/validation-override', requireRole(['ADMIN']), overrideAiValidation);

// Creative Factory (NORQVA-0005 / G1) — matrix, claims, human approval, scorecard
app.get('/api/creative-factory/creatives', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listFactoryCreatives);
// NORQVA-0036: prévia oficial do anúncio (Instagram feed/Stories, Facebook feed), só leitura
app.get('/api/meta/ads/:adId/preview', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getAdPreview);
app.post('/api/creative-factory/batches/:code/import', requireRole(['ADMIN']), importFactoryBatch);
app.patch('/api/creative-factory/claims/:id', requireRole(['ADMIN']), updateFactoryClaim);
app.post('/api/creative-factory/creatives/:id/review', requireRole(['ADMIN']), reviewFactoryCreative);
app.post('/api/creative-factory/creatives/:id/revise', requireRole(['ADMIN', 'CREATIVE']), reviseFactoryCreative);
app.post('/api/creative-factory/creatives/:id/offer', requireRole(['ADMIN', 'CREATIVE']), changeFactoryCreativeOffer);
// NORQVA-0058: lixeira de criativos (só ADMIN, com o código digitado)
app.get('/api/creative-factory/trash', requireRole(['ADMIN']), listCreativeTrash);
app.post('/api/creative-factory/creatives/:id/delete', requireRole(['ADMIN']), deleteFactoryCreative);
app.post('/api/creative-factory/creatives/:id/restore', requireRole(['ADMIN']), restoreFactoryCreative);
app.post('/api/creative-factory/creatives/:id/link-ad', requireRole(['ADMIN']), linkFactoryCreativeAd);
app.post('/api/creative-factory/creatives/:id/file', requireRole(['ADMIN', 'CREATIVE']), attachFactoryCreativeFile);
app.post('/api/creative-factory/creatives/:id/meta-video', requireRole(['ADMIN']), fetchFactoryCreativeMetaVideo);
app.post('/api/creative-factory/creatives/:id/claims', requireRole(['ADMIN', 'CREATIVE']), addFactoryCreativeClaim);
// NORQVA-0032: promessas por produto (verificar segue no PATCH /api/creative-factory/claims/:id, só ADMIN)
app.get('/api/products/:id/claims', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listProductClaims);
app.post('/api/products/:id/claims', requireRole(['ADMIN', 'PRODUCT']), createProductClaim);
app.post('/api/creative-factory/batches/:code/attach-assets', requireRole(['ADMIN']), attachFactoryBatchAssets);
// NORQVA-0013: adjustment tasks + automation API for the Claude routine (token in X-Norqva-Automation-Token)
app.get('/api/creative-factory/adjustments', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), listFactoryAdjustments);
app.post('/api/creative-factory/adjustments/:id/retry', requireRole(['ADMIN']), retryFactoryAdjustment);
app.post('/api/creative-factory/creatives/:id/adjustments', requireRole(['ADMIN']), enqueueFactoryAdjustment);
// NORQVA-0115 (D-0115): Referências (só a estrutura; trava CREATIVE_REFERENCES_ENABLED)
const REFERENCE_READERS = ['ADMIN', 'CREATIVE'];
app.get('/api/creative-references/status', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getReferencesStatus);
app.post('/api/creative-references/screenshots', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, screenshotsBody, postReferenceFromScreenshots);
app.post('/api/creative-references', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, postReferenceFromUrl);
app.get('/api/creative-references', requireRole(REFERENCE_READERS), referencesFlag, listReferences);
app.get('/api/creative-references/:id', requireRole(REFERENCE_READERS), referencesFlag, getReference);
app.delete('/api/creative-references/:id', requireRole(['ADMIN']), referencesFlag, deleteReference);
app.post('/api/creative-references/:id/restore', requireRole(['ADMIN']), referencesFlag, restoreReference);
// NORQVA-0116 (D-0116): geração (página original + anúncios na fábrica) a partir de uma referência
app.post('/api/creative-references/:id/generate', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, postGenerate);
app.get('/api/generated-pages', requireRole(REFERENCE_READERS), referencesFlag, listGeneratedPages);
app.get('/api/generated-pages/:id', requireRole(REFERENCE_READERS), referencesFlag, getGeneratedPage);
app.patch('/api/generated-pages/:id/sections/:order', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, patchGeneratedSection);
app.post('/api/generated-pages/:id/sections/:order/regenerate', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, regenerateGeneratedSection);
app.patch('/api/generated-pages/:id/ads/:creativeId', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, patchGeneratedAd);
app.post('/api/generated-pages/:id/ads/:creativeId/regenerate', requireRole(['ADMIN', 'CREATIVE']), referencesFlag, regenerateGeneratedAd);
app.post('/api/generated-pages/:id/approve', requireRole(['ADMIN']), referencesFlag, approveGeneratedPage);
app.post('/api/generated-pages/:id/publish', requireRole(['ADMIN']), referencesFlag, publishGeneratedPage);
app.post('/api/generated-pages/:id/unpublish', requireRole(['ADMIN']), referencesFlag, unpublishGeneratedPage);
app.delete('/api/generated-pages/:id', requireRole(['ADMIN']), referencesFlag, deleteGeneratedPage);
app.post('/api/generated-pages/:id/restore', requireRole(['ADMIN']), referencesFlag, restoreGeneratedPage);

// NORQVA-0160: vídeo com apresentadora (Fábrica de Criativos). Gasto (aprovar, gerar cena de novo) só ADMIN.
app.get('/api/video-factory/catalog', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, getVideoFactoryCatalog);
app.get('/api/video-factory/productions', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, listVideoProductions);
app.post('/api/video-factory/productions', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, postVideoProduction);
app.get('/api/video-factory/productions/:id', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, getVideoProduction);
app.put('/api/video-factory/productions/:id/script', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, putVideoScript);
app.post('/api/video-factory/productions/:id/approve', requireRole(['ADMIN']), videoFactoryFlag, approveVideoProduction);
app.post('/api/video-factory/productions/:id/scenes/:sceneId/regenerate', requireRole(['ADMIN']), videoFactoryFlag, regenerateVideoScene);
app.post('/api/video-factory/productions/:id/scenes/:sceneId/choose', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, chooseVideoTake);
app.post('/api/video-factory/productions/:id/assemble', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, assembleVideoProduction);
app.post('/api/video-factory/productions/:id/use-in-ad', requireRole(['ADMIN', 'CREATIVE']), videoFactoryFlag, useVideoInAd);
// NORQVA-0117 (D-0117): campanha PAUSADA a partir da página gerada (só ADMIN; ativar continua pelo Sim do plano)
app.get('/api/generated-pages/:id/campaign', requireRole(['ADMIN']), referencesFlag, getGeneratedCampaign);
app.post('/api/generated-pages/:id/campaign', requireRole(['ADMIN']), referencesFlag, postGeneratedCampaign);
// NORQVA-0160: anúncio de vídeo PAUSADO numa campanha da página que já está na Meta (só ADMIN)
app.post('/api/generated-pages/:id/campaign/video-ads', requireRole(['ADMIN']), referencesFlag, addGeneratedVideoAd);
app.get('/api/automation/adjustments/:id', automationGetAdjustment);
app.post('/api/automation/adjustments/:id/status', automationReportAdjustment);
app.post('/api/automation/adjustments/:id/version', automationDeliverAdjustment);
app.get('/api/automation/opportunities/:id', automationGetOpportunity);
app.post('/api/automation/opportunities/:id/status', automationOpportunityStatus);
app.post('/api/automation/opportunities/:id/evaluation', automationOpportunityEvaluation);
app.post('/api/automation/opportunities/:id/plan', automationOpportunityPlan);
app.post('/api/automation/opportunities/:id/validation', automationOpportunityValidation);

// Demographic Intelligence Analytics Core (Gate 16.6E - Read-Only Media Demographics)
app.get('/api/intelligence/demographics', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'CREATIVE', 'PERFORMANCE', 'OPERATIONS']), getDemographicsAnalytics);
app.post('/api/intelligence/demographics/sync', requireRole(['ADMIN']), syncDemographicsData);
app.post('/api/meta/demographics/sync', requireRole(['ADMIN']), syncDemographicsData);

// Market Discovery Core (Gate 07.7 - Read-Only Market Exploration)
app.get('/api/market-discovery/probe', requireRole(['ADMIN', 'INTELLIGENCE']), getMarketDiscoveryProbe);
app.get('/api/market-discovery/search', requireRole(['ADMIN', 'INTELLIGENCE']), searchMarketDiscoveryAds);
app.get('/api/market-discovery/clusters', requireRole(['ADMIN', 'INTELLIGENCE']), getMarketDiscoveryClusters);
app.get('/api/market-discovery/ad/:id', requireRole(['ADMIN', 'INTELLIGENCE']), getMarketDiscoveryAdById);
app.get('/api/market-discovery/queue', requireRole(['ADMIN', 'INTELLIGENCE']), getMarketDiscoveryTestQueue);
app.post('/api/market-discovery/queue', requireRole(['ADMIN', 'INTELLIGENCE']), addToMarketDiscoveryTestQueue);
app.delete('/api/market-discovery/queue/:id', requireRole(['ADMIN', 'INTELLIGENCE']), removeFromMarketDiscoveryTestQueue);
app.post('/api/market-discovery/ingest-live', requireRole(['ADMIN', 'INTELLIGENCE']), ingestOperatorLiveAd);
app.get('/api/market-discovery/live-ads', requireRole(['ADMIN', 'INTELLIGENCE']), getLiveIngestedAds);
app.post('/api/market-discovery/resolve-source', requireRole(['ADMIN', 'INTELLIGENCE']), resolveSourceUrlOrId);
app.post('/api/market-discovery/probe-landing-page', requireRole(['ADMIN', 'INTELLIGENCE']), probeLandingPage);

// Agentic Orchestration Foundation 1.0 (Level 0 Read-Only / Fail-Closed)
app.post('/api/orchestration/sessions', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'PERFORMANCE', 'OPERATIONS']), createOrchestrationSession);
app.get('/api/orchestration/sessions/:id', requireRole(['ADMIN', 'INTELLIGENCE', 'PRODUCT', 'PERFORMANCE', 'OPERATIONS']), getOrchestrationSessionById);

// 5. Centralized Error Handler (Must be registered last)
app.use(errorHandler());

async function startServer() {
  try {
    console.log('Running versioned migrations...');
    await runMigrations(pool);

    if (process.env.SEED_DEMO_DATA === 'true') {
      console.log('Seeding demo data (SEED_DEMO_DATA=true)...');
      await seedDemoData(pool);
    } else {
      console.log('Skipping demo data seeding (SEED_DEMO_DATA is not enabled).');
    }

    const server = app.listen(port, () => {
      console.log(`[Server] NORQVA Hardened Core V1 running on port ${port}`);
    });

    setupGracefulShutdown(server, pool);

    // Initialize Automated Meta Analytics Scheduler (Non-blocking / Isolated)
    try {
      MetaSchedulerService.getInstance().start(pool);
      registerShutdownHook(() => MetaSchedulerService.getInstance().stop());
    } catch (schedulerErr: any) {
      console.error('[Server] Failed to initialize MetaSchedulerService (non-fatal):', schedulerErr.message);
    }

    // H6/H7: vigia do teto dos experimentos a cada 15 min (EXPERIMENT_GUARD_ENABLED=false desliga)
    try {
      registerShutdownHook(startExperimentGuardScheduler(pool));
    } catch (e: any) {
      console.error('[Server] Failed to start experiment guard (non-fatal):', e.message);
    }

    // NORQVA-0120: pausa noturna a cada 2 min (NIGHT_PAUSE_ENABLED=true liga as pausas novas; reativar o que já pausou roda sempre)
    try {
      registerShutdownHook(startNightPauseScheduler(pool));
    } catch (e: any) {
      console.error('[Server] Failed to start night pause (non-fatal):', e.message);
    }

    // NORQVA-0137: freio do mandato do operador a cada 15 min
    try {
      registerShutdownHook(startMandateBrakeScheduler(pool));
    } catch (e: any) {
      console.error('[Server] Failed to start mandate brake (non-fatal):', e.message);
    }

    // NORQVA-0023: varredura de pagamentos e e-mails de acesso (PAYMENT_SWEEP_ENABLED=false desliga)
    try {
      registerShutdownHook(startPaymentSweepScheduler(pool, {
        reconcile: reconcileAndFinalizePayment,
        retryWebhookEvent: retryFailedWebhookEvent
      }));
    } catch (e: any) {
      console.error('[Server] Failed to start payment sweep (non-fatal):', e.message);
    }

    // NORQVA-0125: fila da mensagem para quem não concluiu o pagamento (WHATSAPP_RECOVERY_ENABLED=true liga)
    try {
      registerShutdownHook(startRecoveryScheduler(pool, { reconcile: reconcileAndFinalizePayment }));
    } catch (e: any) {
      console.error('[Server] Failed to start WhatsApp recovery (non-fatal):', e.message);
    }

    // NORQVA-0017: daily EU market collection (MARKET_EU_AUTO_ENABLED=true)
    try {
      registerShutdownHook(startMarketEuScheduler(pool));
    } catch (e: any) {
      console.error('[Server] Failed to start market EU scheduler (non-fatal):', e.message);
    }

    // H1: retenção LGPD de IP/user-agent em decision_events (padrão 180 dias), na subida e a cada 24 h.
    if (process.env.NODE_ENV !== 'test') {
      const days = Math.min(Math.max(Number(process.env.DECISION_EVENTS_PII_RETENTION_DAYS) || 180, 1), 3650);
      const runPurge = async () => {
        const n = await purgeDecisionEventPii(pool, days);
        if (n) console.log(`[DECISION AUDIT] PII retention: ip/user-agent removed from ${n} event(s) older than ${days} days.`);
      };
      void runPurge();
      // NORQVA-0046: mensagens do WhatsApp com mais de 180 dias são apagadas
      const runWhatsAppPurge = async () => {
        try {
          const n = await purgeOldWhatsAppMessages(pool);
          if (n) console.log(`[WhatsApp] retenção: ${n} mensagem(ns) com mais de 180 dias apagada(s).`);
        } catch (e: any) {
          console.error('[WhatsApp] retenção falhou (não fatal):', e?.message || e);
        }
      };
      void runWhatsAppPurge();
      const waPurgeTimer = setInterval(() => void runWhatsAppPurge(), 24 * 60 * 60 * 1000);
      waPurgeTimer.unref();
      registerShutdownHook(() => clearInterval(waPurgeTimer));
      const purgeTimer = setInterval(() => void runPurge(), 24 * 60 * 60 * 1000);
      purgeTimer.unref();
      registerShutdownHook(() => clearInterval(purgeTimer));
    }

    // Initialize Automated CAPI Retry Job (Non-blocking / Isolated)
    if (process.env.NODE_ENV !== 'test') {
      try {
        const capiJob = startCapiRetryJob(pool);
        registerShutdownHook(() => capiJob.stop());
      } catch (retryErr: any) {
        console.error('[Server] Failed to initialize startCapiRetryJob (non-fatal):', retryErr.message);
      }
    }
  } catch (err) {
    console.error('[Server] Initialization failed:', err);
    process.exit(1);
  }
}

const isTestEnv = process.env.NODE_ENV === 'test';
const runTestServer = process.env.RUN_TEST_SERVER === 'true';

// RUN_TEST_SERVER is only effective when NODE_ENV === 'test'
const shouldStart = (!isTestEnv) || (isTestEnv && runTestServer);

if (shouldStart) {
  startServer();
}

export default app;
