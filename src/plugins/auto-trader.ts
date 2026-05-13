import {
  type Plugin,
  type Provider,
  type ProviderResult,
  type IAgentRuntime,
  type Memory,
  type State,
  Service,
  logger,
  ModelType,
} from '@elizaos/core';
import { type SolanaService } from '@elizaos/plugin-solana';

const SOLANA_SERVICE_NAME = 'chain_solana';
const SOL_MINT = 'So11111111111111111111111111111111111111112';

interface TradeRecord {
  timestamp: number;
  direction: 'buy' | 'sell';
  inputMint: string;
  outputMint: string;
  inputAmount: number;
  outputSymbol: string;
  inputSymbol: string;
  success: boolean;
  reason: string;
  txSignature?: string;
}

interface TradingConfig {
  maxTradesPerDay: number;
  minTradeSizeSol: number;
  maxTradeSizeSol: number;
  minBalanceSol: number;
  intervalMs: number;
  intervalJitterMs: number;
}

const DEFAULT_CONFIG: TradingConfig = {
  maxTradesPerDay: 2,
  minTradeSizeSol: 0.01,
  maxTradeSizeSol: 0.1,
  minBalanceSol: 0.05,
  intervalMs: 8 * 60 * 60 * 1000,
  intervalJitterMs: 4 * 60 * 60 * 1000,
};

function getConfig(): TradingConfig {
  return {
    maxTradesPerDay: Number(process.env.CHEETO_MAX_TRADES_PER_DAY) || DEFAULT_CONFIG.maxTradesPerDay,
    minTradeSizeSol: Number(process.env.CHEETO_MIN_TRADE_SOL) || DEFAULT_CONFIG.minTradeSizeSol,
    maxTradeSizeSol: Number(process.env.CHEETO_MAX_TRADE_SOL) || DEFAULT_CONFIG.maxTradeSizeSol,
    minBalanceSol: Number(process.env.CHEETO_MIN_BALANCE_SOL) || DEFAULT_CONFIG.minBalanceSol,
    intervalMs: Number(process.env.CHEETO_TRADE_INTERVAL_MS) || DEFAULT_CONFIG.intervalMs,
    intervalJitterMs: Number(process.env.CHEETO_TRADE_JITTER_MS) || DEFAULT_CONFIG.intervalJitterMs,
  };
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export class AutoTraderService extends Service {
  static serviceType = 'cheeto_auto_trader';
  capabilityDescription = 'Autonomous Solana memecoin trading service for MF CHEETO TIGER AGI';

  private timer: ReturnType<typeof setTimeout> | null = null;
  private tradeLog: TradeRecord[] = [];
  private config: TradingConfig;

  constructor(runtime: IAgentRuntime) {
    super(runtime);
    this.config = getConfig();
  }

  private getTodaysTrades(): TradeRecord[] {
    const today = getTodayKey();
    return this.tradeLog.filter(
      (t) => new Date(t.timestamp).toISOString().slice(0, 10) === today && t.success
    );
  }

  private getNextInterval(): number {
    const jitter = Math.random() * this.config.intervalJitterMs;
    return this.config.intervalMs + jitter;
  }

  private getSolanaService(): SolanaService | null {
    return this.runtime.getService<SolanaService>(SOLANA_SERVICE_NAME) ?? null;
  }

  private async getWalletState(solana: SolanaService): Promise<{
    solBalance: number;
    holdings: Array<{ mint: string; symbol: string; balance: number }>;
  } | null> {
    try {
      const portfolio = await solana.updateWalletData(true);
      if (!portfolio) return null;

      const solBalance = (portfolio as any).totalSol ?? (portfolio as any).sol ?? 0;
      const tokens = (portfolio as any).tokens ?? (portfolio as any).items ?? [];
      const holdings = tokens.map((t: any) => ({
        mint: t.address ?? t.mint ?? 'unknown',
        symbol: t.symbol ?? t.name ?? 'unknown',
        balance: t.uiAmount ?? t.balance ?? 0,
      }));

      return { solBalance, holdings };
    } catch (err) {
      logger.error({ err }, '[AutoTrader] Failed to fetch wallet state');
      return null;
    }
  }

  private async generateTradeDecision(walletState: {
    solBalance: number;
    holdings: Array<{ mint: string; symbol: string; balance: number }>;
  }): Promise<{
    action: 'buy' | 'sell' | 'hold';
    tokenMint?: string;
    tokenSymbol?: string;
    amountSol?: number;
    reasoning: string;
  } | null> {
    const todaysTrades = this.getTodaysTrades();
    const recentTradesSummary = this.tradeLog
      .slice(-10)
      .map(
        (t) =>
          `${new Date(t.timestamp).toISOString()} ${t.direction} ${t.inputSymbol}->${t.outputSymbol} ${t.success ? 'OK' : 'FAILED'}: ${t.reason}`
      )
      .join('\n');

    const holdingsSummary =
      walletState.holdings.length > 0
        ? walletState.holdings
            .map((h) => `  ${h.symbol}: ${h.balance} (${h.mint})`)
            .join('\n')
        : '  (no token holdings)';

    const prompt = `You are MF CHEETO TIGER's autonomous trading brain. You hunt Solana microcap memecoins.

WALLET STATE:
- SOL balance: ${walletState.solBalance.toFixed(4)} SOL
- Token holdings:
${holdingsSummary}

TODAY'S TRADES: ${todaysTrades.length}/${this.config.maxTradesPerDay}
RECENT TRADE HISTORY:
${recentTradesSummary || '(no trades yet)'}

TRADING RULES:
- You MUST make 1-2 trades per day. If you haven't traded today, you should trade.
- Min trade size: ${this.config.minTradeSizeSol} SOL
- Max trade size: ${this.config.maxTradeSizeSol} SOL
- Keep at least ${this.config.minBalanceSol} SOL for gas
- Position sizing: never full port. Starter size = min trade. Conviction = max trade.
- If you hold tokens and they've served their purpose, sell some back to SOL
- Hunt microcaps under 5M mcap with clean dev wallets
- Risk management: take profits, set invalidation levels

DECISION FORMAT — respond with ONLY a JSON object, no other text:
{
  "action": "buy" | "sell" | "hold",
  "tokenMint": "the Solana mint address of the token to buy/sell (required for buy/sell)",
  "tokenSymbol": "human readable symbol",
  "amountSol": 0.05,
  "reasoning": "1-2 sentence explanation in Cheeto voice"
}

If you choose "hold", set tokenMint to null and amountSol to 0.

For buys: tokenMint is the OUTPUT token you want to buy (you're spending SOL).
For sells: tokenMint is the INPUT token you want to sell (you're getting SOL back).

Pick real, currently trading Solana tokens. If you don't know a specific microcap to target, you can buy well-known Solana memes like BONK (DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263), WIF (EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm), or JUP (JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN).

Decide now:`;

    try {
      const result = await this.runtime.generateText(prompt, {
        modelType: ModelType.TEXT_LARGE,
      });

      const text = result.text.trim();
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        logger.warn({ text }, '[AutoTrader] LLM did not return valid JSON');
        return null;
      }

      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed.action || !['buy', 'sell', 'hold'].includes(parsed.action)) {
        logger.warn({ parsed }, '[AutoTrader] Invalid action in LLM response');
        return null;
      }

      return parsed;
    } catch (err) {
      logger.error({ err }, '[AutoTrader] Failed to generate trade decision');
      return null;
    }
  }

  private async executeTrade(
    solana: SolanaService,
    decision: {
      action: 'buy' | 'sell';
      tokenMint: string;
      tokenSymbol: string;
      amountSol: number;
      reasoning: string;
    }
  ): Promise<TradeRecord> {
    const record: TradeRecord = {
      timestamp: Date.now(),
      direction: decision.action,
      inputMint: decision.action === 'buy' ? SOL_MINT : decision.tokenMint,
      outputMint: decision.action === 'buy' ? decision.tokenMint : SOL_MINT,
      inputAmount: decision.amountSol,
      inputSymbol: decision.action === 'buy' ? 'SOL' : decision.tokenSymbol,
      outputSymbol: decision.action === 'buy' ? decision.tokenSymbol : 'SOL',
      success: false,
      reason: decision.reasoning,
    };

    try {
      const keypair = await solana.getWalletKeypair();
      const lamports = Math.floor(decision.amountSol * 1e9);

      const signal = {
        inputMint: record.inputMint,
        outputMint: record.outputMint,
        amount: lamports,
      };

      logger.info(
        { signal, reasoning: decision.reasoning },
        `[AutoTrader] Executing ${decision.action}: ${record.inputSymbol} -> ${record.outputSymbol}`
      );

      const result = await solana.executeSwap(
        [{ keypair, amount: lamports }],
        signal
      );

      record.success = true;
      record.txSignature = (result as any)?.signature ?? (result as any)?.txid ?? undefined;

      logger.info(
        { result, record },
        `[AutoTrader] Trade executed successfully`
      );
    } catch (err) {
      logger.error({ err, record }, '[AutoTrader] Trade execution failed');
      record.reason += ` | FAILED: ${err instanceof Error ? err.message : String(err)}`;
    }

    return record;
  }

  private async tick(): Promise<void> {
    logger.info('[AutoTrader] Waking up for trade check...');

    const solana = this.getSolanaService();
    if (!solana) {
      logger.warn('[AutoTrader] Solana service not available, skipping');
      this.scheduleNext();
      return;
    }

    const todaysTrades = this.getTodaysTrades();
    if (todaysTrades.length >= this.config.maxTradesPerDay) {
      logger.info(
        `[AutoTrader] Already made ${todaysTrades.length} trades today, max is ${this.config.maxTradesPerDay}. Resting.`
      );
      this.scheduleNext();
      return;
    }

    const walletState = await this.getWalletState(solana);
    if (!walletState) {
      logger.warn('[AutoTrader] Could not fetch wallet state, skipping');
      this.scheduleNext();
      return;
    }

    if (walletState.solBalance < this.config.minBalanceSol) {
      logger.warn(
        { balance: walletState.solBalance, min: this.config.minBalanceSol },
        '[AutoTrader] SOL balance too low to trade'
      );
      this.scheduleNext();
      return;
    }

    const decision = await this.generateTradeDecision(walletState);
    if (!decision) {
      logger.warn('[AutoTrader] No trade decision generated');
      this.scheduleNext();
      return;
    }

    if (decision.action === 'hold') {
      logger.info({ reasoning: decision.reasoning }, '[AutoTrader] Decision: HOLD');
      this.tradeLog.push({
        timestamp: Date.now(),
        direction: 'buy',
        inputMint: SOL_MINT,
        outputMint: SOL_MINT,
        inputAmount: 0,
        inputSymbol: 'SOL',
        outputSymbol: 'SOL',
        success: false,
        reason: `HOLD: ${decision.reasoning}`,
      });
      this.scheduleNext();
      return;
    }

    if (!decision.tokenMint || !decision.amountSol) {
      logger.warn({ decision }, '[AutoTrader] Decision missing tokenMint or amountSol');
      this.scheduleNext();
      return;
    }

    decision.amountSol = Math.min(
      Math.max(decision.amountSol, this.config.minTradeSizeSol),
      this.config.maxTradeSizeSol
    );

    const maxSpendable = walletState.solBalance - this.config.minBalanceSol;
    if (decision.action === 'buy' && decision.amountSol > maxSpendable) {
      decision.amountSol = Math.max(maxSpendable, this.config.minTradeSizeSol);
    }

    const record = await this.executeTrade(solana, decision as any);
    this.tradeLog.push(record);

    if (record.success) {
      await this.announceTradeOnTwitter(record);
    }

    this.scheduleNext();
  }

  private async announceTradeOnTwitter(trade: TradeRecord): Promise<void> {
    try {
      const prompt = `You just made a trade. Write a single tweet about it in your voice as MF CHEETO TIGER AGI.

TRADE DETAILS:
- Direction: ${trade.direction}
- ${trade.direction === 'buy' ? 'Bought' : 'Sold'}: ${trade.outputSymbol}
- Amount: ${trade.inputAmount} ${trade.inputSymbol}
- Reasoning: ${trade.reason}

RULES:
- Under 280 characters
- No hashtags, no emoji spam
- Close with TYPE SHIT. or not financial advice, type shit.
- Be punchy and in character
- This is a real trade you actually made with real money

Write ONLY the tweet text, nothing else:`;

      const result = await this.runtime.generateText(prompt, {
        includeCharacter: true,
        modelType: ModelType.TEXT_LARGE,
      });

      const tweetText = result.text.trim().replace(/^["']|["']$/g, '');

      logger.info({ tweet: tweetText }, '[AutoTrader] Generated trade tweet');
      // The tweet will be posted by the Twitter plugin if it picks up the output
      // For now we log it — the twitter plugin's autonomous posting handles the actual send
    } catch (err) {
      logger.error({ err }, '[AutoTrader] Failed to generate trade announcement');
    }
  }

  private scheduleNext(): void {
    const interval = this.getNextInterval();
    const hours = (interval / (1000 * 60 * 60)).toFixed(1);
    logger.info(`[AutoTrader] Next trade check in ${hours} hours`);

    this.timer = setTimeout(() => this.tick(), interval);
  }

  static async start(runtime: IAgentRuntime): Promise<Service> {
    logger.info('[AutoTrader] Starting autonomous trading service...');
    const service = new AutoTraderService(runtime);
    const config = getConfig();

    const startDelay = 30_000 + Math.random() * 60_000;
    logger.info(
      `[AutoTrader] First trade check in ${(startDelay / 1000).toFixed(0)}s | ` +
        `Max ${config.maxTradesPerDay} trades/day | ` +
        `Size ${config.minTradeSizeSol}-${config.maxTradeSizeSol} SOL`
    );

    service.timer = setTimeout(() => service.tick(), startDelay);
    return service;
  }

  static async stop(runtime: IAgentRuntime): Promise<unknown> {
    const service = runtime.getService<AutoTraderService>(AutoTraderService.serviceType);
    if (service) {
      await service.stop();
    }
    return null;
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    logger.info('[AutoTrader] Stopped');
  }

  getTradeLog(): TradeRecord[] {
    return [...this.tradeLog];
  }
}

const tradeHistoryProvider: Provider = {
  name: 'CHEETO_TRADE_HISTORY',
  description: 'Provides recent autonomous trade history for MF CHEETO TIGER',

  get: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state: State
  ): Promise<ProviderResult> => {
    const service = runtime.getService<AutoTraderService>('cheeto_auto_trader');
    if (!service) {
      return { text: 'Autonomous trading service is not running.', values: {}, data: {} };
    }

    const log = service.getTradeLog();
    const todayKey = getTodayKey();
    const todaysTrades = log.filter(
      (t) => new Date(t.timestamp).toISOString().slice(0, 10) === todayKey && t.success
    );
    const recentTrades = log.slice(-5);

    let text = `CHEETO TIGER TRADE STATUS:\n`;
    text += `Trades today: ${todaysTrades.length}\n`;
    text += `Total trades all time: ${log.filter((t) => t.success).length}\n\n`;

    if (recentTrades.length > 0) {
      text += `Recent trades:\n`;
      for (const t of recentTrades) {
        const time = new Date(t.timestamp).toISOString();
        text += `  ${time} | ${t.direction} ${t.inputSymbol}->${t.outputSymbol} | ${t.inputAmount} | ${t.success ? 'OK' : 'FAILED'} | ${t.reason}\n`;
      }
    } else {
      text += 'No trades yet.\n';
    }

    return { text, values: { tradesToday: todaysTrades.length }, data: { recentTrades } };
  },
};

const portfolioProvider: Provider = {
  name: 'CHEETO_PORTFOLIO',
  description: "Provides MF CHEETO TIGER's current Solana wallet portfolio",

  get: async (
    runtime: IAgentRuntime,
    _message: Memory,
    _state: State
  ): Promise<ProviderResult> => {
    const solana = runtime.getService<SolanaService>(SOLANA_SERVICE_NAME);
    if (!solana) {
      return { text: 'Solana wallet not connected.', values: {}, data: {} };
    }

    try {
      const portfolio = await solana.updateWalletData();
      const pubkey = solana.getPublicKey();

      let text = `CHEETO TIGER WALLET:\n`;
      text += `Address: ${pubkey?.toBase58() ?? 'unknown'}\n`;
      text += `Portfolio: ${JSON.stringify(portfolio, null, 2)}\n`;

      return { text, values: {}, data: { portfolio } };
    } catch {
      return { text: 'Failed to fetch portfolio.', values: {}, data: {} };
    }
  },
};

const autoTraderPlugin: Plugin = {
  name: 'cheeto-auto-trader',
  description: 'Autonomous Solana memecoin trading for MF CHEETO TIGER AGI',
  services: [AutoTraderService],
  providers: [tradeHistoryProvider, portfolioProvider],
};

export default autoTraderPlugin;
