import json, os, sys
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt; import numpy as np
H = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1] if len(sys.argv) > 1 else H
G = json.load(open(os.path.join(H, "..", "contracts-hh", "experiments", "results.json")))["gas"]; S = json.load(open(H + "/governance_results.json"))
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 8.5, "axes.spines.top": False, "axes.spines.right": False})
K = ["create_3_milestones", "donate_first", "donate_repeat", "request_release", "vote", "finalize_release", "withdraw", "claim_refund", "cancel"]
f, a = plt.subplots(figsize=(4.4, 3.0)); y = np.arange(len(K))
a.barh(y - .2, [G["v1"].get(k, 0) / 1000 for k in K], .4, color="#2a78d6", label="v1"); a.barh(y + .2, [G["v2"].get(k, 0) / 1000 for k in K], .4, color="#eb6834", label="v2")
a.set_yticks(y); a.set_yticklabels([k.replace("_", " ") for k in K]); a.invert_yaxis(); a.set_xlabel("Gas used (thousands)"); a.legend(frameon=False)
f.tight_layout(); f.savefig(OUT + "/fig_gas.png", dpi=230); plt.close()
f, ax = plt.subplots(1, 2, figsize=(4.6, 2.5), sharey=True); T = [t * 100 for t in S["turnout"]]
C = {"v1": "#2a78d6", "q10": "#1baf7a", "q20": "#eb6834", "q33": "#52514e"}
for r in S["rules"]:
    ax[0].plot(T, [x * 100 for x in S["res"][r]["honest"]], "o-", ms=3, color=C[r], label="silence = consent" if r == "v1" else f"quorum {r[1:]}%")
    ax[1].plot(T, [x * 100 for x in S["res"][r]["fraud"]], "o-", ms=3, color=C[r])
ax[0].set_title("Honest milestone released", fontsize=8.5); ax[1].set_title("Fraudulent milestone released", fontsize=8.5)
for x in ax: x.set_xlabel("Donor turnout (%)")
ax[0].set_ylabel("% of trials"); ax[0].legend(frameon=False, fontsize=6.8)
f.tight_layout(); f.savefig(OUT + "/fig_governance.png", dpi=230); plt.close()
f, a = plt.subplots(figsize=(4.0, 2.4))
for r, c, l in (("v1", "#2a78d6", "silence = consent"), ("q20", "#eb6834", "quorum 20%")):
    a.plot([s * 100 for s in S["sybil"][r]["share"]], [x * 100 for x in S["sybil"][r]["fraud_released"]], "o-", color=c, label=l)
a.set_xlabel("Share of funds donated by the creator's own wallets (%)"); a.set_ylabel("Fraudulent release passes (%)"); a.legend(frameon=False)
f.tight_layout(); f.savefig(OUT + "/fig_sybil.png", dpi=230); plt.close(); print("ok")
