import supabase, { usingDemo } from '../config/database.js';
import { portfolios as demoPortfolios, transactions as demoTransactions } from '../config/demoData.js';

const locks = new Set();

/**
 * Accrue 15% interest compounding every 24 hours for completed deposits.
 * Records each day's accrual as a completed deposit transaction with symbol 'INT'.
 */
export async function accrueInterestForUser(userId) {
  if (!userId) return;
  if (locks.has(userId)) return;
  locks.add(userId);

  try {
    if (usingDemo) {
      // ── DEMO MODE (IN-MEMORY) ACCRUAL ──
      const p = demoPortfolios.get(userId);
      if (!p) return;

      const txns = demoTransactions.get(userId) || [];
      const completedDeposits = txns.filter(t => 
        t.type === 'deposit' && 
        t.status === 'completed' && 
        t.asset_symbol !== 'INT'
      );

      let totalInterestAccrued = 0;
      const now = new Date();

      for (const dep of completedDeposits) {
        const depTime = new Date(dep.created_at);
        const diffMs = now - depTime;
        const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
        
        if (days <= 0) continue;

        const amount = parseFloat(dep.total_amount || 0);
        let currentDayValue = amount;

        for (let k = 1; k <= days; k++) {
          const expectedHash = `interest_${dep.id}_day_${k}`;
          const exists = txns.some(t => t.tx_hash === expectedHash);
          
          const interestForThisDay = currentDayValue * 0.15;
          currentDayValue += interestForThisDay;

          if (!exists) {
            const interestTx = {
              id: 'txn-int-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
              user_id: userId,
              type: 'deposit',
              asset_symbol: 'INT',
              asset_id: 'interest',
              asset_name: 'Daily Interest (15%)',
              quantity: null,
              price_at_time: null,
              total_amount: interestForThisDay,
              status: 'completed',
              tx_hash: expectedHash,
              created_at: new Date(depTime.getTime() + k * 24 * 60 * 60 * 1000).toISOString()
            };

            txns.unshift(interestTx);
            p.balance = parseFloat(p.balance || 0) + interestTx.total_amount;
            totalInterestAccrued += interestTx.total_amount;
          }
        }
      }

      if (totalInterestAccrued > 0) {
        demoTransactions.set(userId, txns);
        demoPortfolios.set(userId, p);
      }

    } else {
      // ── PRODUCTION MODE (SUPABASE) ACCRUAL ──
      // 1. Fetch completed deposits for user
      const { data: deposits, error: depErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .eq('type', 'deposit')
        .eq('status', 'completed');

      if (depErr || !deposits) return;

      // Filter out interest payments (asset_symbol: INT)
      const completedDeposits = deposits.filter(d => d.asset_symbol !== 'INT');

      // 2. Fetch already credited interest hashes to check existence
      const { data: interestTxns, error: intErr } = await supabase
        .from('transactions')
        .select('tx_hash')
        .eq('user_id', userId)
        .eq('type', 'deposit')
        .eq('asset_symbol', 'INT');

      if (intErr) return;

      const existingHashes = new Set((interestTxns || []).map(t => t.tx_hash));
      const now = new Date();
      let totalInterestAccrued = 0;
      const txnsToInsert = [];

      for (const dep of completedDeposits) {
        const depTime = new Date(dep.created_at);
        const diffMs = now - depTime;
        const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
        
        if (days <= 0) continue;

        const amount = parseFloat(dep.total_amount || 0);
        let currentDayValue = amount;

        for (let k = 1; k <= days; k++) {
          const expectedHash = `interest_${dep.id}_day_${k}`;
          const interestForThisDay = currentDayValue * 0.15;
          currentDayValue += interestForThisDay;

          if (!existingHashes.has(expectedHash)) {
            txnsToInsert.push({
              user_id: userId,
              type: 'deposit',
              asset_symbol: 'INT',
              asset_id: 'interest',
              asset_name: 'Daily Interest (15%)',
              quantity: null,
              price_at_time: null,
              total_amount: interestForThisDay,
              status: 'completed',
              tx_hash: expectedHash,
              created_at: new Date(depTime.getTime() + k * 24 * 60 * 60 * 1000).toISOString()
            });
            totalInterestAccrued += interestForThisDay;
          }
        }
      }

      if (txnsToInsert.length > 0) {
        // Insert transactions
        const { error: insErr } = await supabase
          .from('transactions')
          .insert(txnsToInsert);

        if (!insErr) {
          // Fetch current portfolio balance
          const { data: portfolio, error: portErr } = await supabase
            .from('portfolios')
            .select('balance')
            .eq('user_id', userId)
            .single();

          if (!portErr && portfolio) {
            const newBalance = parseFloat(portfolio.balance || 0) + totalInterestAccrued;
            await supabase
              .from('portfolios')
              .update({ balance: newBalance })
              .eq('user_id', userId);
          }
        }
      }
    }
  } catch (err) {
    console.error('Interest accrual error for user', userId, err);
  } finally {
    locks.delete(userId);
  }
}
