import {
  GOLD_PER_USD,
  calculateConvertGoldBucks,
  getMinCashoutGold,
  type OfferwallProviderId,
  type PayoutMethod,
  type ProfileSnapshot,
  type WithdrawalRecord,
} from '@valleyyield/shared';
import { useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';

interface VaultModalProps {
  profile: ProfileSnapshot;
  devToolsEnabled: boolean;
  busy: boolean;
  onClose: () => void;
  onBindAccount: (email: string, password: string) => Promise<void>;
  onSimulateOfferwall: (
    provider: OfferwallProviderId,
    revenueUsd: number,
    offerTitle: string,
  ) => void;
  onConvertGoldToBucks: (amountGold: number, source: 'available' | 'pending') => Promise<void>;
  onRequestWithdrawal: (
    method: PayoutMethod,
    destination: string,
    amountGold: number,
  ) => Promise<void>;
  onAdminReviewWithdrawal: (
    withdrawalId: string,
    decision: 'approve' | 'reject',
  ) => Promise<void>;
}

type VaultTab = 'account' | 'offerwalls' | 'cashout' | 'admin';

const METHOD_LABELS: Record<PayoutMethod, string> = {
  crypto_faucetpay: 'FaucetPay Crypto ($1.00 min)',
  crypto_usdc_polygon: 'Polygon USDC ($1.00 min)',
  paypal: 'PayPal Payout ($5.00 min)',
  gift_card: 'Digital Gift Card ($5.00 min)',
};

function formatClearance(seconds: number): string {
  if (seconds <= 0) return 'Clearing...';
  const days = Math.floor(seconds / 86_400);
  const hrs = Math.floor((seconds % 86_400) / 3600);
  if (days > 0) return `${days}d ${hrs}h`;
  const mins = Math.max(1, Math.floor((seconds % 3600) / 60));
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function VaultModal({
  profile,
  devToolsEnabled,
  busy,
  onClose,
  onBindAccount,
  onSimulateOfferwall,
  onConvertGoldToBucks,
  onRequestWithdrawal,
  onAdminReviewWithdrawal,
}: VaultModalProps) {
  const { monetization } = profile;
  const [tab, setTab] = useState<VaultTab>(monetization.accountBound ? 'offerwalls' : 'account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('crypto_faucetpay');
  const [destination, setDestination] = useState('');
  const [amountGoldStr, setAmountGoldStr] = useState('1000');

  const [adminRows, setAdminRows] = useState<WithdrawalRecord[]>([]);

  useEffect(() => {
    if (!devToolsEnabled || tab !== 'admin') return;
    let active = true;
    void apiClient.devListWithdrawals().then((res) => {
      if (active) setAdminRows(res.withdrawals);
    });
    return () => {
      active = false;
    };
  }, [devToolsEnabled, tab, profile.monetization.withdrawals.length, profile.harvestGold]);

  const minGold = getMinCashoutGold(payoutMethod);
  const parsedAmount = Number(amountGoldStr) || 0;
  const { circuitBreaker } = monetization;

  return (
    <div
      data-testid="vault-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Valley Vault & Cashout Rails"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="wood-panel w-full max-w-[700px] max-h-[85vh] flex flex-col p-3 sm:p-4 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#4a2610]">
              🏦 VALLEY VAULT &amp; CASHOUT RAILS
            </div>
            <div className="text-[11px] text-[#6b3a1b]">
              GPT Water-Only Partners (~220 W/$1) • Account Binding • 1,000 HG = $1.00
            </div>
          </div>
          <button
            type="button"
            data-testid="close-vault-modal-btn"
            onClick={onClose}
            className="zone-chip pixel-font px-2 py-1 text-[10px]"
          >
            ✕ Close
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <div className="wood-inner px-2.5 py-1.5 flex flex-col">
            <span className="text-[10px] text-[#6b3a1b]">Available Gold</span>
            <span data-testid="vault-available-gold" className="pixel-font text-xs font-bold text-[#73420a]">
              🪙 {profile.harvestGold.toFixed(2)} HG
            </span>
          </div>
          <div className="wood-inner px-2.5 py-1.5 flex flex-col">
            <span className="text-[10px] text-[#6b3a1b]">Pending Gold (14d Hold)</span>
            <span data-testid="vault-pending-gold" className="pixel-font text-xs font-bold text-[#9a3412]">
              ⏳ {profile.pendingGold.toFixed(2)} HG
            </span>
          </div>
          <div className="wood-inner px-2.5 py-1.5 flex flex-col col-span-2 sm:col-span-1">
            <span className="text-[10px] text-[#6b3a1b]">Account Status</span>
            <span
              data-testid="account-bound-badge"
              className={`pixel-font text-[10px] font-bold truncate ${
                monetization.accountBound ? 'text-[#166534]' : 'text-[#9a3412]'
              }`}
            >
              {monetization.accountBound ? `✓ ${monetization.boundEmail}` : '🔓 Guest (Bind Required)'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-testid="vault-tab-account"
            onClick={() => setTab('account')}
            className={`zone-chip pixel-font py-1.5 px-2.5 text-[9.5px] font-bold ${
              tab === 'account' ? 'active' : ''
            }`}
          >
            🔐 Account {monetization.accountBound ? '✓' : '●'}
          </button>
          <button
            type="button"
            data-testid="vault-tab-offerwalls"
            onClick={() => setTab('offerwalls')}
            className={`zone-chip pixel-font py-1.5 px-2.5 text-[9.5px] font-bold ${
              tab === 'offerwalls' ? 'active' : ''
            }`}
          >
            🎯 Offerwalls ({monetization.providers.length})
          </button>
          <button
            type="button"
            data-testid="vault-tab-cashout"
            onClick={() => setTab('cashout')}
            className={`zone-chip pixel-font py-1.5 px-2.5 text-[9.5px] font-bold ${
              tab === 'cashout' ? 'active' : ''
            }`}
          >
            💸 Cashout
          </button>
          {devToolsEnabled && (
            <button
              type="button"
              data-testid="vault-tab-admin"
              onClick={() => setTab('admin')}
              className={`zone-chip pixel-font py-1.5 px-2.5 text-[9.5px] font-bold ${
                tab === 'admin' ? 'active' : ''
              }`}
            >
              🛡️ Admin Queue
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2.5">
          {tab === 'account' && (
            <div data-testid="vault-account-panel" className="flex flex-col gap-3">
              {monetization.accountBound ? (
                <div className="bg-[#dcfce7] border border-[#16a34a] rounded p-3 flex flex-col gap-1 text-[#14532d]">
                  <div className="pixel-font text-[11px] font-bold">✅ ACCOUNT VERIFIED &amp; BOUND</div>
                  <div className="text-xs">
                    Bound Email: <b>{monetization.boundEmail}</b>
                  </div>
                  <div className="text-[11px]">
                    Password secured locally with per-user scrypt salt. Offerwall S2S credits and cashouts are unlocked.
                  </div>
                </div>
              ) : (
                <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col gap-2.5">
                  <div className="pixel-font text-[11px] font-bold text-[#4a2610]">
                    🔐 BIND LOCAL ACCOUNT (REQUIRED FOR OFFERWALLS &amp; CASHOUT)
                  </div>
                  <div className="text-[11px] text-[#6b3a1b]">
                    Protect your Harvest Gold &amp; prevent duplicate payouts. Passwords are salted &amp; hashed locally using <code>crypto.scrypt</code>.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="email"
                      data-testid="bind-email-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="farmer@example.com"
                      className="bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="password"
                      data-testid="bind-password-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password (8+ chars)"
                      className="bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="bind-account-btn"
                      disabled={busy}
                      onClick={() => {
                        void onBindAccount(email, password);
                      }}
                      className="pixel-font px-3.5 py-1.5 rounded text-[10px] font-bold bg-[#2a7b4f] hover:bg-[#359460] border border-[#184d31] text-white"
                    >
                      🔒 Bind Email &amp; Password
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'offerwalls' && (
            <>
              {!monetization.accountBound && (
                <div className="bg-[#fff4e6] border border-[#d97706] rounded p-2.5 flex items-center justify-between gap-2 text-[11px]">
                  <span>⚠️ Bind a local account before completing offerwalls so S2S water credits can settle.</span>
                  <button
                    type="button"
                    onClick={() => setTab('account')}
                    className="pixel-font px-2.5 py-1 rounded text-[9.5px] font-bold bg-[#d97706] text-white shrink-0"
                  >
                    Bind Now
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {monetization.providers.map((prov) => (
                  <div
                    key={prov.id}
                    className="bg-[#f7e7cb] border border-[#b9834c] rounded p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="pixel-font text-[10.5px] font-bold text-[#4a2610]">
                          {prov.name}
                        </span>
                        <span className="pixel-font text-[8.5px] px-1.5 py-0.5 rounded bg-[#fff4da] border border-[#c99b66] uppercase font-bold">
                          {prov.category}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#6b3a1b] mt-1">{prov.description}</div>
                      <div className="text-[10px] font-bold text-[#1f5e16] mt-1">
                        Rate: {prov.waterPerUsd} W + {prov.bonusBucksPerUsd} B / $1.00
                      </div>
                    </div>

                    {devToolsEnabled && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#d8b482]">
                        <button
                          type="button"
                          data-testid={`sim-offer-${prov.id}-030`}
                          disabled={busy}
                          onClick={() => onSimulateOfferwall(prov.id, 0.3, `${prov.name} Micro Survey`)}
                          className="pixel-font px-2 py-1 rounded text-[9px] font-bold bg-[#0284c7] hover:bg-[#0369a1] border border-[#075985] text-white"
                        >
                          Sim $0.30 (66W)
                        </button>
                        <button
                          type="button"
                          data-testid={`sim-offer-${prov.id}-100`}
                          disabled={busy}
                          onClick={() => onSimulateOfferwall(prov.id, 1.0, `${prov.name} Milestone`)}
                          className="pixel-font px-2 py-1 rounded text-[9px] font-bold bg-[#2a7b4f] hover:bg-[#359460] border border-[#184d31] text-white"
                        >
                          Sim $1.00 (220W)
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {monetization.pendingGoldLots.length > 0 && (
                <div className="bg-[#fff4e6] border border-[#d97706] rounded p-2.5 flex flex-col gap-1.5">
                  <div className="pixel-font text-[9.5px] font-bold text-[#9a3412]">
                    ⏳ PENDING GOLD CLEARANCE LOTS (14-DAY HOLD FOR &gt;$0.50 OFFERS)
                  </div>
                  {monetization.pendingGoldLots.map((lot) => (
                    <div
                      key={lot.id}
                      className="flex items-center justify-between text-[10.5px] bg-[#fffaf0] border border-[#eab308]/50 rounded px-2 py-1"
                    >
                      <span>
                        <b>+{lot.amountGold.toFixed(2)} HG</b> (TX: {lot.sourceTransactionId ?? 'offer'})
                      </span>
                      <span className="font-mono font-bold text-[#9a3412]">
                        Clears in {formatClearance(lot.remainingSeconds)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  RECENT S2S OFFERWALL CREDITS
                </div>
                {monetization.recentPostbacks.length === 0 ? (
                  <div className="text-[11px] text-[#7a4b25]">
                    No offerwall credits yet. Complete an offer to gain Backed Water!
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 text-[10.5px]">
                    {monetization.recentPostbacks.map((tx) => (
                      <div
                        key={tx.transactionId}
                        className="flex items-center justify-between gap-2 bg-[#fff7e8] border border-[#d6b180] rounded px-2 py-1"
                      >
                        <span className="truncate font-semibold">
                          [{tx.provider}] {tx.offerTitle} (${tx.revenueUsd.toFixed(2)})
                        </span>
                        <span className="font-mono font-bold text-[#1d4ed8] shrink-0">
                          +{tx.waterCredited}W +{tx.bucksBonus}B
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'cashout' && (
            <div data-testid="vault-cashout-panel" className="flex flex-col gap-2.5">
              <div
                data-testid="circuit-breaker-status"
                className={`rounded border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                  circuitBreaker.paused
                    ? 'bg-[#fee2e2] border-[#dc2626] text-[#991b1b]'
                    : 'bg-[#dcfce7] border-[#16a34a] text-[#14532d]'
                }`}
              >
                <span className="pixel-font text-[9.5px] font-bold">
                  {circuitBreaker.paused
                    ? '⛔ 24H CIRCUIT BREAKER PAUSED (>60% CAP)'
                    : '🟢 PAYOUT RAILS HEALTHY'}
                </span>
                <span className="font-mono font-semibold">
                  24h Out: ${circuitBreaker.withdrawals24hUsd.toFixed(2)} / $
                  {circuitBreaker.maxWithdrawals24hUsd.toFixed(2)} (Rev $
                  {circuitBreaker.revenue24hUsd.toFixed(2)})
                </span>
              </div>

              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="pixel-font text-[10px] font-bold text-[#4a2610]">
                    ⚡ 1.25× REINVESTMENT BONUS (HG → FARM BUCKS)
                  </div>
                  <div className="text-[11px] text-[#6b3a1b]">
                    Convert 10 HG into {calculateConvertGoldBucks(10)} Farm Bucks immediately to expand faster!
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    data-testid="convert-gold-bucks-btn"
                    disabled={busy || profile.harvestGold < 10}
                    onClick={() => {
                      void onConvertGoldToBucks(Math.min(100, Math.floor(profile.harvestGold)), 'available');
                    }}
                    className="pixel-font px-3 py-1.5 rounded text-[9.5px] font-bold bg-[#d97706] hover:bg-[#b45309] border border-[#92400e] text-white disabled:opacity-45"
                  >
                    Convert Gold → 1.25× Bucks
                  </button>
                  {profile.pendingGold >= 10 && (
                    <button
                      type="button"
                      data-testid="convert-pending-bucks-btn"
                      disabled={busy}
                      onClick={() => {
                        void onConvertGoldToBucks(Math.min(100, Math.floor(profile.pendingGold)), 'pending');
                      }}
                      className="pixel-font px-3 py-1.5 rounded text-[9.5px] font-bold bg-[#0284c7] hover:bg-[#0369a1] border border-[#075985] text-white disabled:opacity-45"
                    >
                      Convert Pending → Bucks
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-[#f7e7cb] border border-[#b9834c] rounded p-3 flex flex-col gap-2">
                <div className="pixel-font text-[10.5px] font-bold text-[#4a2610]">
                  💸 REQUEST PAYOUT REVIEW
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    data-testid="withdrawal-method-select"
                    value={payoutMethod}
                    onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
                    className="bg-[#fffaf0] border border-[#b9834c] rounded px-2 py-1.5 text-xs font-semibold"
                  >
                    {(Object.keys(METHOD_LABELS) as PayoutMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    data-testid="withdrawal-destination-input"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="Wallet / FaucetPay / PayPal email"
                    className="bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={minGold}
                    step={100}
                    data-testid="withdrawal-amount-input"
                    value={amountGoldStr}
                    onChange={(e) => setAmountGoldStr(e.target.value)}
                    className="bg-[#fffaf0] border border-[#b9834c] rounded px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span>
                    Min: <b>{minGold} HG</b> (${(minGold / GOLD_PER_USD).toFixed(2)}) • Requesting:{' '}
                    <b>${(Math.max(0, parsedAmount) / GOLD_PER_USD).toFixed(2)}</b>
                  </span>
                  <button
                    type="button"
                    data-testid="submit-withdrawal-btn"
                    disabled={
                      busy ||
                      !monetization.accountBound ||
                      parsedAmount < minGold ||
                      profile.harvestGold < parsedAmount
                    }
                    onClick={() => {
                      void onRequestWithdrawal(payoutMethod, destination, parsedAmount);
                    }}
                    className="pixel-font px-3.5 py-1.5 rounded text-[10px] font-bold bg-[#2a7b4f] hover:bg-[#359460] border border-[#184d31] text-white disabled:opacity-45"
                  >
                    Submit Withdrawal
                  </button>
                </div>
              </div>

              <div className="bg-[#f9ecd5] border border-[#c79963] rounded p-2.5">
                <div className="pixel-font text-[9.5px] font-bold text-[#5d2f14] mb-1.5">
                  YOUR WITHDRAWAL HISTORY
                </div>
                {monetization.withdrawals.length === 0 ? (
                  <div className="text-[11px] text-[#7a4b25]">No withdrawal requests submitted yet.</div>
                ) : (
                  <div className="flex flex-col gap-1 text-[10.5px]">
                    {monetization.withdrawals.map((w) => (
                      <div
                        key={w.id}
                        data-testid={`withdrawal-row-${w.id}`}
                        className="flex items-center justify-between gap-2 bg-[#fff7e8] border border-[#d6b180] rounded px-2.5 py-1.5"
                      >
                        <span className="truncate">
                          <b>{w.amountGold} HG</b> (${w.amountUsd.toFixed(2)}) via {w.method} → {w.destination}
                        </span>
                        <span className="pixel-font text-[8.5px] px-1.5 py-0.5 rounded uppercase font-bold bg-[#fff4da] border border-[#c99b66] shrink-0">
                          {w.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'admin' && devToolsEnabled && (
            <div data-testid="vault-admin-panel" className="flex flex-col gap-2">
              <div className="pixel-font text-[10px] font-bold text-[#4a2610]">
                🛡️ DEV WITHDRAWAL REVIEW QUEUE ({adminRows.length})
              </div>
              {adminRows.length === 0 ? (
                <div className="text-[11px] text-[#7a4b25]">No withdrawal requests in queue.</div>
              ) : (
                <div className="flex flex-col gap-1.5 text-[10.5px]">
                  {adminRows.map((w) => (
                    <div
                      key={w.id}
                      data-testid={`admin-withdrawal-${w.id}`}
                      className="bg-[#fff7e8] border border-[#d6b180] rounded p-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold">
                          ${w.amountUsd.toFixed(2)} ({w.amountGold} HG) • {w.method} → {w.destination}
                        </div>
                        <div className="text-[10px] text-[#7a4b25] uppercase">Status: {w.status}</div>
                      </div>
                      {w.status === 'pending_review' ? (
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid={`admin-approve-${w.id}`}
                            disabled={busy}
                            onClick={() => {
                              void onAdminReviewWithdrawal(w.id, 'approve').then(() =>
                                apiClient.devListWithdrawals().then((r) => setAdminRows(r.withdrawals)),
                              );
                            }}
                            className="pixel-font px-2 py-1 rounded text-[9px] font-bold bg-[#2a7b4f] text-white"
                          >
                            ✓ Approve
                          </button>
                          <button
                            type="button"
                            data-testid={`admin-reject-${w.id}`}
                            disabled={busy}
                            onClick={() => {
                              void onAdminReviewWithdrawal(w.id, 'reject').then(() =>
                                apiClient.devListWithdrawals().then((r) => setAdminRows(r.withdrawals)),
                              );
                            }}
                            className="pixel-font px-2 py-1 rounded text-[9px] font-bold bg-[#b91c1c] text-white"
                          >
                            ✕ Reject
                          </button>
                        </div>
                      ) : (
                        <span className="pixel-font text-[9px] px-2 py-0.5 rounded bg-[#dcfce7] text-[#14532d] uppercase font-bold">
                          {w.status}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
