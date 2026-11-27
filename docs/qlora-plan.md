# QLoRA plan (later, not run)

- **Goal:** better tool choice and plain explanations from Qwen3 8B on the unit server, especially for Hindi and Hinglish questions.
- **Data:** synthetic only. Generate question and tool-call pairs from the training case and templates, plus explanation pairs whose numbers come from real tool outputs. No real case data, ever.
- **Method:** 4-bit QLoRA, rank 16, on tool selection and explanation; held-out set is `backend/tests/ai_eval/questions.json` extended to 100 per language.
- **Release rule:** at least 95 percent correct tool choice, 100 percent correct refusals, zero validator failures on 500 sampled answers.
- **Rollback:** the adapter is versioned in System health; the rule based router stays as fallback.
