// Research experiments for the CryptoCrowdfunding paper. Run: npx hardhat test experiments/experiments.test.js
// Writes experiments/results.json (gas, invariant fuzzing, attack demonstrations).
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const fs = require("fs"); const path = require("path");
const OUT = {}; const E = (x) => ethers.parseEther(String(x));
const VOTE = 3 * 86400, INACT = 30 * 86400;

async function deploy(v2, quorum = 0) {
  const F = await ethers.getContractFactory(v2 ? "CryptoCrowdfundingV2" : "CryptoCrowdfunding");
  return v2 ? F.deploy(VOTE, INACT, quorum) : F.deploy(VOTE, INACT);
}
async function mk(d, creator, n, per = 1) {
  const dl = (await time.latest()) + 30 * 86400;
  const t = Array.from({ length: n }, (_, i) => "Milestone " + (i + 1)); const a = t.map(() => E(per));
  const tx = await d.connect(creator).createCampaign("Clean water for Ward 7", "Story ".repeat(40), "Water", "https://example.org/img.jpg", dl, t, a);
  return { tx, id: (await d.campaignCount()) - 1n, goal: E(per * n) };
}
const gas = async (p) => Number((await (await p).wait()).gasUsed);

describe("CryptoCrowdfunding research experiments", function () {
  this.timeout(600000);

  it("E1 gas cost of every action (v1 and v2)", async () => {
    const S = await ethers.getSigners(); const res = {};
    for (const v2 of [false, true]) {
      const d = await deploy(v2); const r = {};
      r.deploy = Number((await d.deploymentTransaction().wait()).gasUsed);
      for (const n of [1, 3, 5]) { const { tx } = await mk(d, S[0], n); r[`create_${n}_milestones`] = Number((await tx.wait()).gasUsed); }
      const { id } = await mk(d, S[0], 3);
      r.donate_first = await gas(d.connect(S[1]).donate(id, "for the kids", { value: E(1) }));
      r.donate_repeat = await gas(d.connect(S[1]).donate(id, "", { value: E(0.5) }));
      r.donate_new_donor_no_note = await gas(d.connect(S[2]).donate(id, "", { value: E(1.5) }));
      r.request_release = await gas(d.connect(S[0]).requestRelease(id));
      r.vote = await gas(d.connect(S[1]).vote(id, true));
      await time.increase(VOTE + 1);
      r.finalize_release = await gas(d.finalizeVote(id));
      if (v2) r.withdraw = await gas(d.connect(S[0]).withdraw());
      r.post_update = await gas(d.connect(S[0]).postUpdate(id, "Pipes bought; receipts uploaded."));
      r.cancel = await gas(d.connect(S[0]).cancel(id));
      r.claim_refund = await gas(d.connect(S[1]).claimRefund(id));
      res[v2 ? "v2" : "v1"] = r;
    }
    OUT.gas = res;
  });

  it("E2 invariant fuzzing: random action sequences never break the money rules", async () => {
    const S = await ethers.getSigners(); const d = await deploy(false); const addr = await d.getAddress();
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const stats = { campaigns: 0, actions: 0, reverted: 0, ok_by_action: {}, checks: 0, violations: 0, released_wei: 0n, refunded_wei: 0n, dust_wei: 0n };
    const paidOut = {}; // creator/donor received
    for (let k = 0; k < 100; k++) {
      const creator = S[1 + (k % 3)]; const n = 1 + Math.floor(rnd() * 5);
      const { id, goal } = await mk(d, creator, n, 0.2 + Math.round(rnd() * 10) / 10); stats.campaigns++;
      const donors = S.slice(5, 5 + 2 + Math.floor(rnd() * 8));
      const given = {}; let refunded = 0n;
      for (let step = 0; step < 60; step++) {
        const r = rnd(); stats.actions++; const act = r < .35 ? 'donate' : r < .45 ? 'request' : r < .65 ? 'vote' : r < .75 ? 'finalize' : r < .8 ? 'cancel' : r < .88 ? 'refund' : r < .93 ? 'time' : 'inactivity_cancel';
        try {
          if (r < 0.35) { const who = donors[Math.floor(rnd() * donors.length)]; const c = await d.getCampaign(id);
            let v = goal / BigInt(2 + Math.floor(rnd() * 6)); const left = c.goal - c.raised; if (v > left) v = left; if (v == 0n) v = 1n;
            await d.connect(who).donate(id, "", { value: v }); given[who.address] = (given[who.address] || 0n) + v; }
          else if (r < 0.45) await d.connect(creator).requestRelease(id);
          else if (r < 0.65) await d.connect(donors[Math.floor(rnd() * donors.length)]).vote(id, rnd() < 0.7);
          else if (r < 0.75) { await time.increase(VOTE + 1); await d.finalizeVote(id); }
          else if (r < 0.8) await d.connect(creator).cancel(id);
          else if (r < 0.88) { const who = donors[Math.floor(rnd() * donors.length)]; const b = await d.refundableOf(id, who.address);
            await d.connect(who).claimRefund(id); refunded += b; }
          else if (r < 0.93) await time.increase(Math.floor(rnd() * 40 * 86400));
          else await d.connect(donors[0]).cancelForInactivity(id);
          stats.ok_by_action[act] = (stats.ok_by_action[act] || 0) + 1;
        } catch (e) { stats.reverted++; }
        // invariants
        const c = await d.getCampaign(id); stats.checks++;
        const sumGiven = Object.values(given).reduce((a, b) => a + b, 0n);
        const ok = c.raised === sumGiven && c.released <= c.raised && c.raised <= c.goal && refunded <= c.raised - c.released;
        if (!ok) stats.violations++;
      }
      // everyone claims at the end
      const c = await d.getCampaign(id); const st = Number(await d.status(id));
      if (st === 2 || st === 3) { for (const w of donors) { const b = await d.refundableOf(id, w.address); if (b > 0n) { await d.connect(w).claimRefund(id); refunded += b; } }
        const c2 = await d.getCampaign(id); const pool = st === 2 ? c2.raised : c2.refundPool; stats.dust_wei += pool - refunded; }
      stats.released_wei += c.released; stats.refunded_wei += refunded;
    }
    const bal = await ethers.provider.getBalance(addr); stats.contract_balance_wei = bal;
    OUT.fuzz = Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]));
    expect(stats.violations).to.equal(0);
  });

  it("E3 attack: creator that cannot receive ETH freezes the vote and locks donor funds (v1); fixed in v2", async () => {
    const S = await ethers.getSigners(); const res = {};
    for (const v2 of [false, true]) {
      const d = await deploy(v2); const R = await (await ethers.getContractFactory("RevertingCreator")).deploy();
      const dl = (await time.latest()) + 10 * 86400; await R.create(await d.getAddress(), dl, E(2)); const id = 0n;
      await d.connect(S[1]).donate(id, "", { value: E(2) }); await R.request(await d.getAddress(), id); await time.increase(VOTE + 1);
      let finalizeReverts = false; try { await d.finalizeVote(id); } catch (e) { finalizeReverts = true; }
      await time.increase(INACT + 1);
      let inactCancel = false; try { await d.connect(S[1]).cancelForInactivity(id); inactCancel = true; } catch (e) {}
      let refund = 0n; try { const b = await d.refundableOf(id, S[1].address); if (b > 0n) { await d.connect(S[1]).claimRefund(id); refund = b; } } catch (e) {}
      const locked = await ethers.provider.getBalance(await d.getAddress());
      const bal1 = await ethers.provider.getBalance(S[1].address);
      res[v2 ? "v2" : "v1"] = { finalize_reverts: finalizeReverts, donor_can_cancel_for_inactivity: inactCancel, donor_refund_wei: refund.toString(), eth_locked_in_contract_wei: locked.toString() };
    }
    OUT.lock_attack = res;
    expect(res.v1.finalize_reverts).to.equal(true); expect(res.v1.eth_locked_in_contract_wei).to.equal(E(2).toString());
  });

  it("E4 attack: creator self-donation outvotes honest donors (v1); blocked for the creator address in v2", async () => {
    const S = await ethers.getSigners(); const res = {};
    for (const v2 of [false, true]) {
      const d = await deploy(v2); const { id } = await mk(d, S[0], 2, 5); // goal 10 ETH
      for (const w of [S[1], S[2], S[3]]) await d.connect(w).donate(id, "", { value: E(2) }); // honest 6 ETH
      let selfOk = true; try { await d.connect(S[0]).donate(id, "", { value: E(4) }); } catch (e) { selfOk = false; }
      if (!selfOk) await d.connect(S[9]).donate(id, "", { value: E(4) }); // creator's second wallet (sybil)
      await d.connect(S[0]).requestRelease(id);
      for (const w of [S[1], S[2]]) await d.connect(w).vote(id, false); // 4 ETH says no
      try { await d.connect(S[0]).vote(id, true); } catch (e) {}
      await d.connect(S[9]).vote(id, true).catch(() => {});
      await time.increase(VOTE + 1); await d.finalizeVote(id);
      const m = await d.getMilestones(id);
      res[v2 ? "v2" : "v1"] = { creator_address_could_donate: selfOk, milestone_released_despite_majority_of_honest_donors_against: Number(m[0].state) === 2 };
    }
    OUT.self_vote = res;
  });

  after(() => fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(OUT, null, 1)));
});
