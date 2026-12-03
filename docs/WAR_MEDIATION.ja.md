# 戦争の仲介

[English](WAR_MEDIATION.md)

外交が有効なあいだ、年に1回（`src/sim/war-mediation.ts` の `updateWarMediation`）、730日以上続いている戦争が30%の確率で仲介される。仲介国は、どちらの側とも交戦しておらず、協調性が0.6以上で、両交戦国からの信頼が45以上の独立国のうち最大の国。両陣営の戦争疲労が15増え（講和交渉が起きやすくなる）、仲介国への好感度が3上がる。年代記には `mediation` の見出しが出る。

## 人質の交換

和平が成立すると、条約の40%は貴族の人質交換で締めくくられる（`src/sim/diplomatic-peace.ts` の `exchangeHostages`）。元の敵国どうしの信頼が8、好感度が5上がり、見出し `hostage-exchange` が出る。
