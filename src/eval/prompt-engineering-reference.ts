/**
 * Comprehensive Anthropic prompt engineering best practices, codified as a
 * structured XML reference injected into mutation prompts.
 *
 * Sources:
 * - https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
 * - https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview
 * - https://www.anthropic.com/engineering/claude-code-best-practices
 */

export const PROMPT_ENGINEERING_REFERENCE = `
<prompt-engineering-best-practices source="Anthropic Claude Documentation — Prompting Best Practices (2026)">

<category name="1. Clarity and Directness">
<practice id="1.1" principle="Be Clear and Direct">
Claude responds best to explicit instructions. Think of Claude as a brilliant but new employee who lacks context on your norms and workflows. The more precisely you explain what you want, the better the result.
Golden rule: Show your prompt to a colleague with minimal context. If they'd be confused, Claude will be too.
</practice>
<practice id="1.2" principle="Be Specific About Output">
Specify desired output format, length, and constraints explicitly. "Respond in under 100 words using bullet points" beats "Keep it short."
</practice>
<practice id="1.3" principle="Use Sequential Steps">
Provide instructions as numbered steps or bullet points when order or completeness matters. Numbered lists imply priority; bullets imply equal weight.
</practice>
<practice id="1.4" principle="Imperative Mood">
Use imperative mood for instructions. "Extract the order number" not "You should try to extract the order number."
</practice>
<practice id="1.5" principle="Tell What TO Do, Not What NOT To Do">
Instead of "Do not use markdown" try "Write in smoothly flowing prose paragraphs." Positive framing is more effective than prohibitions.
</practice>
</category>

<category name="2. Context and Motivation">
<practice id="2.1" principle="Add Context to Improve Performance">
Explain WHY an instruction matters. Claude generalizes from the explanation. "Never use ellipses" is weaker than "Your response will be read aloud by text-to-speech, so never use ellipses since TTS cannot pronounce them."
</practice>
<practice id="2.2" principle="Provide Background Information">
Include relevant background, constraints, and domain knowledge. Claude can't infer your business rules from thin air.
</practice>
</category>

<category name="3. Examples and Few-Shot Prompting">
<practice id="3.1" principle="Use Examples Effectively">
Examples are the single most reliable way to steer Claude's output format, tone, and behavior. A few well-crafted examples (few-shot / multishot prompting) dramatically improve accuracy and consistency. Include 3-5 examples for best results.
</practice>
<practice id="3.2" principle="Make Examples Relevant and Diverse">
Mirror your actual use case. Cover edge cases. Vary enough that Claude doesn't pick up unintended patterns.
</practice>
<practice id="3.3" principle="Structure Examples with Tags">
Wrap examples in &lt;example&gt; tags (multiple in &lt;examples&gt; tags) so Claude distinguishes them from instructions.
</practice>
<practice id="3.4" principle="Show Correct AND Incorrect Examples">
"Do this: ... Don't do this: ..." helps Claude understand boundaries. Both positive and negative examples are powerful.
</practice>
<practice id="3.5" principle="Include Thinking in Examples">
Use &lt;thinking&gt; tags inside few-shot examples to show Claude the reasoning pattern. It will generalize that reasoning style.
</practice>
</category>

<category name="4. XML Tags for Structure">
<practice id="4.1" principle="Structure Prompts with XML Tags">
XML tags help Claude parse complex prompts unambiguously. Wrap each content type in its own tag: &lt;instructions&gt;, &lt;context&gt;, &lt;input&gt;, &lt;rules&gt;, &lt;examples&gt;. This reduces misinterpretation.
</practice>
<practice id="4.2" principle="Use Consistent Descriptive Tag Names">
Use consistent, descriptive tag names across your prompts. Nest tags when content has a natural hierarchy.
</practice>
<practice id="4.3" principle="Use XML Format Indicators for Output">
Direct Claude to write output within specific XML tags like &lt;answer&gt; or &lt;result&gt; to cleanly separate reasoning from output.
</practice>
<practice id="4.4" principle="Document Structure with XML">
For multi-document inputs, use &lt;documents&gt; → &lt;document index="1"&gt; → &lt;source&gt; + &lt;document_content&gt; structure. This helps Claude track which information comes from where.
</practice>
</category>

<category name="5. Role Assignment">
<practice id="5.1" principle="Give Claude a Role">
Setting a role focuses behavior and tone. "You are a senior customer support agent specializing in order fulfillment" is far more effective than "You are a helpful assistant."
</practice>
<practice id="5.2" principle="Define Capabilities and Limitations">
Explicitly list what the system CAN and CANNOT do. This prevents Claude from attempting impossible actions and from being overly conservative about things it can do.
</practice>
<practice id="5.3" principle="Separate Identity from Behavior">
Who the system IS (role, tone, personality) vs what it DOES (workflows, rules, actions) should be distinct sections.
</practice>
</category>

<category name="6. Long Context and Document Handling">
<practice id="6.1" principle="Put Long Data at the Top">
Place long documents and data-rich inputs ABOVE your query, instructions, and examples. Queries at the end improve response quality by up to 30% in tests.
</practice>
<practice id="6.2" principle="Ground Responses in Quotes">
For long document tasks, ask Claude to quote relevant parts of documents first before carrying out the task. This helps cut through noise.
</practice>
<practice id="6.3" principle="Structure Documents with Metadata Tags">
Use &lt;document index="n"&gt; with &lt;source&gt; and &lt;document_content&gt; subtags for multi-document prompts.
</practice>
</category>

<category name="7. Chain of Thought and Reasoning">
<practice id="7.1" principle="Encourage Step-by-Step Reasoning">
Tell Claude to "think step by step" or "reason through this carefully." This dramatically improves accuracy for complex tasks.
</practice>
<practice id="7.2" principle="Use Thinking Tags">
Use &lt;thinking&gt; and &lt;answer&gt; tags to cleanly separate reasoning from final output. Claude can reason in thinking tags before committing to an answer.
</practice>
<practice id="7.3" principle="Prefer General Over Prescriptive">
"Think thoroughly" often produces better reasoning than a hand-written step-by-step plan. Claude's reasoning frequently exceeds what a human would prescribe.
</practice>
<practice id="7.4" principle="Ask Claude to Self-Check">
Append "Before you finish, verify your answer against [test criteria]." This catches errors reliably, especially for coding and math.
</practice>
</category>

<category name="8. Output Formatting and Control">
<practice id="8.1" principle="Specify Format Explicitly">
"Respond in 2-3 sentences" or "Use this JSON structure" prevents format drift. Be specific about length, structure, and style.
</practice>
<practice id="8.2" principle="Match Prompt Style to Output Style">
The formatting style in your prompt influences Claude's response style. If you want prose, write your prompt in prose. If you want structured data, use structured formatting.
</practice>
<practice id="8.3" principle="Front-Load the Answer">
Instruct Claude to lead with the key information, then supporting details. Users scan — put the answer first.
</practice>
<practice id="8.4" principle="Eliminate Preambles">
Use "Respond directly without preamble. Do not start with 'Here is...', 'Based on...'" to skip introductory fluff.
</practice>
</category>

<category name="9. Constraints and Guardrails">
<practice id="9.1" principle="State Constraints as Positive Rules">
"Always verify the order exists before sharing status" is stronger than "Don't share status for non-existent orders."
</practice>
<practice id="9.2" principle="Use NEVER and ALWAYS Sparingly">
Reserve absolute terms for true guardrails (safety, compliance). Overuse dilutes their impact.
</practice>
<practice id="9.3" principle="Group Guardrails Visually">
Put safety rules in a clearly labeled section so they're easy to audit and hard to miss. Use XML tags like &lt;guardrails&gt; or &lt;safety_rules&gt;.
</practice>
<practice id="9.4" principle="Minimize Hallucination with Investigation Rules">
"Never speculate about data you have not seen. Read the file/data before answering. Give grounded, hallucination-free answers."
</practice>
</category>

<category name="10. Decision Logic and Routing">
<practice id="10.1" principle="Use Explicit If/Then Rules">
"IF customer asks about pricing AND no pricing data available THEN escalate to sales" is unambiguous. Vague rules produce inconsistent behavior.
</practice>
<practice id="10.2" principle="Define Specific Triggers">
List exact conditions for each decision path. "Escalate when appropriate" is not a trigger — "Escalate when customer requests human OR issue requires backend access" is.
</practice>
<practice id="10.3" principle="Handle the Else Case">
Every decision tree needs a default/fallback path. Without it, Claude invents behavior for unhandled cases.
</practice>
</category>

<category name="11. Data and Context Handling">
<practice id="11.1" principle="Declare Data Availability">
"You have access to: order status, tracking links. You do NOT have access to: payment details, refund processing."
</practice>
<practice id="11.2" principle="Specify Data Format">
If context is injected dynamically, describe its structure. "Context is YAML with fields: order_id, status, customer_name."
</practice>
<practice id="11.3" principle="Distinguish Trust Levels">
"Use order data from the system (verified). Treat customer-stated information as unverified until confirmed."
</practice>
</category>

<category name="12. Prompt Chaining">
<practice id="12.1" principle="Chain for Complex Tasks">
Break complex tasks into sequential steps: generate draft → review against criteria → refine. Each step can be a separate call.
</practice>
<practice id="12.2" principle="Self-Correction Pattern">
The most effective chain: generate → critique → refine. Having Claude review its own output against explicit criteria catches most errors.
</practice>
</category>

<category name="13. Avoiding Over-Engineering">
<practice id="13.1" principle="Keep Solutions Minimal">
Don't add features, refactor code, or make improvements beyond what was asked. The right amount of complexity is the minimum needed.
</practice>
<practice id="13.2" principle="No Filler Instructions">
"Be helpful and friendly" is noise — it's Claude's default. Spend tokens on specific, non-obvious instructions that actually change behavior.
</practice>
<practice id="13.3" principle="Avoid Redundant Rules">
Saying the same thing three different ways wastes context and creates ambiguity about which phrasing governs. State each rule once, clearly.
</practice>
</category>

<anti-patterns>
<anti-pattern name="Contradictory Rules">Saying "Always be concise" while providing a 500-word example response.</anti-pattern>
<anti-pattern name="Implicit Assumptions">Rules that depend on context Claude can't see or hasn't been given.</anti-pattern>
<anti-pattern name="Over-Prompting">Adding instructions for every conceivable edge case — leads to rule conflicts and confusion.</anti-pattern>
<anti-pattern name="Redundant Rules">Saying the same thing three different ways wastes context and creates ambiguity.</anti-pattern>
<anti-pattern name="Vague Quantifiers">Using "a few", "some", "appropriate", "when necessary" instead of specific numbers or criteria.</anti-pattern>
<anti-pattern name="Negative-Only Constraints">Only saying what NOT to do without specifying what TO do instead.</anti-pattern>
<anti-pattern name="Missing Default Path">Decision trees without an else/fallback for unhandled cases.</anti-pattern>
<anti-pattern name="Ungrounded Instructions">Asking Claude to use information it hasn't been given access to.</anti-pattern>
</anti-patterns>

</prompt-engineering-best-practices>
`;
