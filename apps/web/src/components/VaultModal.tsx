import type { OfferwallProviderId, ProfileSnapshot } from '@valleyyield/shared';
import { useState } from 'react';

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
}

type VaultTab = 'offerwalls' | 'account';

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
}: VaultModalProps) {
  const { monetization } = profile;
  const [tab, setTab] = useState<VaultTab>(monetization.accountBound ? 'offerwalls' : 'account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <div
      data-testid="vault-modal"
      className="pointer-events-auto absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="wood-panel w-full max-w-[680px] max-h-[84vh] flex flex-col p-3 sm:p-4 gap-2.5 text-[#3d210f]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="pixel-font text-xs sm:text-sm font-bold text-[#4a2610]">
              🏦 VALLEY VAULT &amp; OFFERWALLS
            </div>
            <div className="text-[11px] text-[#6b3a1b]">
              GPT-Compliant Water-Only Partners (~220 W/$1.00) • Local Account Binding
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
        </div>
      </div>
    </div>
  );
}
