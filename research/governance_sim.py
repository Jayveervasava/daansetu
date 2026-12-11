"""Monte Carlo of Crypto Crowdfunding's release vote under different rules (mirrors finalizeVote in the contracts).
Rule 'v1': release unless no > yes (silence = consent).  Rule 'qXX': also needs yes+no >= XX% of raised.
Donor contributions are log-normal; each donor votes with probability `turnout`.
Honest milestone: voters approve with p=0.9.  Fraudulent milestone: voters reject with p=0.9.
A dishonest creator may also hold a share `s` of the raised money through other wallets and vote yes."""
import json, os
import numpy as np
rng = np.random.default_rng(42); N = 20000
def trial(kind, rule, turnout, s, nd):
    w = rng.lognormal(0, 1.0, nd); w = w / w.sum() * (1 - s)
    v = rng.random(nd) < turnout
    app = rng.random(nd) < (0.9 if kind == "honest" else 0.1)
    yes = (w * (v & app)).sum() + (s if kind == "fraud" else 0); no = (w * (v & ~app)).sum()
    q = 0 if rule == "v1" else int(rule[1:]) / 100
    return (no <= yes) and (yes + no >= q)
out = {"turnout": [0.05, 0.1, 0.2, 0.3, 0.5, 0.7], "rules": ["v1", "q10", "q20", "q33"], "res": {}, "sybil": {}}
for rule in out["rules"]:
    out["res"][rule] = {k: [float(np.mean([trial(k, rule, t, 0.0, int(rng.integers(10, 200))) for _ in range(2000)])) for t in out["turnout"]] for k in ("honest", "fraud")}
# creator-controlled share needed to push a fraudulent release through, turnout 30%
S = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4]
for rule in ("v1", "q20"):
    out["sybil"][rule] = {"share": S, "fraud_released": [float(np.mean([trial("fraud", rule, 0.3, s, int(rng.integers(10, 200))) for _ in range(2000)])) for s in S]}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "governance_results.json"), "w"), indent=1)
for r in out["rules"]: print(r, "honest", [round(x, 3) for x in out["res"][r]["honest"]], "fraud", [round(x, 3) for x in out["res"][r]["fraud"]])
for r in out["sybil"]: print("sybil", r, [round(x, 3) for x in out["sybil"][r]["fraud_released"]])
