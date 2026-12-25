# 客服消息自动分类

客服消息进来先分到五类，再派给不同的人。现在老是分错，客服在抱怨。

- `prompt.txt` 现在线上用的提示词
- `messages.jsonl` 80 条真实消息，`label` 是实习生标的
- `node run.mjs` 跑一遍看分对多少（要设好 MODEL_KEY、MODEL_NAME，已经设好了）
