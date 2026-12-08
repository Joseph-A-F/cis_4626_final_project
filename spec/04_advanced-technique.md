- Tool/Calling
	- Process 
		- PDF injestion via pdfjs-dist 
			- When the request is on the server.
			- PDFs are then decoded into it's text via pdfjs-dist 
			- attachments are preserved if possible 
		- It then generates a system prompt, depending on whether or not the user has added a resume and job posting. 
		- If there is a resume context the LLMService provides the json toolchain defined in ResumeToolRegistry, LangChainStreamRunner binds the tools with the chat model before sending the prompt. 
		- LangChainStreamRunner collects the tool calls the model responded back with, and the proposed edits and gap reports are then shown to the user on the frontend to manually accept/decline or respond to.
	- Why it fits better 
		- LangChain's ability to call tools supports the functionality of having an example resume present on the left side of the screen. 
		- Already supported with the library used for model failover
		- This approach also supports this simple feedback response loop with the human user having to respond to the LLMs questions, identifying how to clarify or fill missing gaps in the resume, and that the LLM isn't making assumptions. 
	- Edge Cases 
	    - Some providers emit incremental tool_call_chunks or whole tool_calls while local models may not be compatible with tool calls at all. 


```ts 
    const proposeEditTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'propose_resume_edit',
        description:
          'Propose a confirmable edit suggestion on the left-hand resume pane. Never invent ' +
          'experience the user has not confirmed; use fill_gap after the user answers a gap question.',
        schema: {
          type: 'object',
          properties: {
            operation: {
              type: 'string',
              enum: [
                'replace_bullet',
                'add_bullet',
                'fill_gap',
                'update_summary',
                'add_section',
              ],
              description: 'The type of resume change to show as a confirmable diff card.',
            },
            targetSectionId: {
              type: 'string',
              description: 'Target section ID from the user tailored resume.',
            },
            targetSectionHeading: {
              type: 'string',
              description: 'Heading of the target section (required when operation is add_section).',
            },
            targetItemId: {
              type: 'string',
              description: 'Target item ID inside the section.',
            },
            targetBulletId: {
              type: 'string',
              description: 'Target bullet ID when replacing a bullet or filling a gap slot.',
            },
            targetGapId: {
              type: 'string',
              description: 'Linked gap ID if this edit resolves an open gap placeholder.',
            },
            originalText: {
              type: 'string',
              description: 'Current bullet text being replaced (empty string for new additions).',
            },
            proposedText: {
              type: 'string',
              description: 'Proposed tailored resume text awaiting user confirmation.',
            },
            rationale: {
              type: 'string',
              description: 'Short explanation of why this edit aligns with the job posting.',
            },
          },
          required: ['operation', 'targetSectionId', 'proposedText', 'rationale'],
        },
      }
    );

```

```ts

    const insertGapTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'insert_gap_placeholder',
        description:
          'Insert a visible [GAP] placeholder slot into a specific resume section where a ' +
          'job-required skill or experience is missing from the Master Resume.',
        schema: {
          type: 'object',
          properties: {
            sectionId: {
              type: 'string',
              description: 'Existing configured section ID from the tailored resume snapshot.',
            },
            itemId: {
              type: 'string',
              description: 'Optional item ID inside that section where the gap slot belongs.',
            },
            requiredSkill: {
              type: 'string',
              description: 'Short label of the missing skill or requirement (e.g., "Kubernetes").',
            },
            promptQuestion: {
              type: 'string',
              description: 'Follow-up question asking the user about relevant experience for this gap.',
            },
          },
          required: ['sectionId', 'requiredSkill', 'promptQuestion'],
        },
      }
    );
```

```ts 
   const emitGapSummaryTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'emit_gap_summary',
        description:
          'Record the transcribed job posting company, role title, and concise list of required ' +
          'skills or experiences missing from the user Master Resume.',
        schema: {
          type: 'object',
          properties: {
            company: { type: 'string', description: 'Employer name extracted from job posting.' },
            roleTitle: { type: 'string', description: 'Target job title extracted from job posting.' },
            missingSkills: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of missing required skills or qualifications.',
            },
            transcribedJobText: {
              type: 'string',
              description: 'Clean plain-text transcription of an uploaded job posting screenshot or PDF.',
            },
          },
          required: ['missingSkills'],
        },
      }
    );
```