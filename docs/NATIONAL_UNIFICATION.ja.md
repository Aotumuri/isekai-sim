# 民族統一

[English](NATIONAL_UNIFICATION.md)

同じ民族の隣国どうしは、平和的に統一できます（`src/sim/national-unification.ts`の`updateNationalUnification`）。審査は政情不安が有効で、20年が過ぎてから、世界内の1年ごとに行われます。

- **条件。** 国境を接し、従属国でなく、戦争中でない2国で、国民の過半数（50%以上）が同じ主要民族であり、互いへの好感度が55以上・信頼が50以上で、双方の統治者の協調性が0.5以上であること。
- **統一。** 条件を満たす組は毎年6%の確率で統一し、1年に最大1組です。小さい国が大きい国に加わり（「National unification」見出し、種類`national-unification`）、領土・軍・備蓄・国庫が引き継がれ（`territory-transfer.ts`の`unification`移譲）、派閥からも抜けます。
