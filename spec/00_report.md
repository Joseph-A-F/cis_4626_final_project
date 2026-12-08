# CIS 4626 Final Project Report (5–8 Pages Excluding Appendices)


## 1. Introduction

Recruiters are using more automated filters to focus human effort onto a number of applicants that they can manage. Tailoring resumes to job posting is increasingly seen as required to have luck in getting hired or at least seen. AI could, and has already been utilized for this tailoring, but there isn't software that provides a more interactive experience for tailoring resumes, that keeps humans in the loop. This project was developed to provide that experience. 

The application window is organized with the resume on the left and the chat window on the right. When setting up this profile, the program would allow for importing the user's master resume and that information would be saved in the user's local storage on their browser. The user would save a PDF or screenshot of the job posting webpage on LinkedIn or the employer's website and upload it to the chatbot prompt. The chatbot would transcribe the screenshot or PDF populate the job-application workspace (across three tabs: Resume Review, Master Resume, and Applications) that includes a job-specific resume directly copied from the master resume, including gaps where skills and experience required for the job application are missing from the master resume. The chatbot would then generate a summary of what is missing. After reviewing the chatbot's response, the user would iterate on the resume by responding to the chatbot's questions to fill in the blank spaces the chatbot left to denote missing skills and experience.  Accepted refinements can be optionally synced back into the resume via the "Also save ot master Resume" toggle, enriching future applications without overwriting unrelated sections.  After applying on the employer's website, the user would check off the job posting as applied on the web application, and it would be added to a table of pending job applications, tracking how long it's been since the user applied and the current stage. The Idea is to gradually accumulate material for tailored resumes for each job, so each job application makes the next one easier and easier. 

#### User Personas 

The following is the user personas for this project that will be used in evaluation of the effectiveness of this application. 

1) Marathon Applier 
   -  Background: 
       - New Grad/ Career Switcher with coursework/projects including personal projects but with some missing skills. 
       - Has familiarity in languages like Java, Python and C but doesn't have much familiarity in Javascript.
     - Target Role and Gaps in their resume:
       - They lack familiarity in full vibe-coding, and only used it assisstively in a full editor. 
       - Personal projects are largely for personal use but is failing to consider other people using their hobby projects as something worth including in their resume. 
       - Has a hackathon project but fails to consider adding the fact he won in the project. 
1) Thin-Resume Undergrad
    - Background:
	     - Senior Undergrad or bootcamp grad with 1 internship and 2 class/hackathon projects and coursework 
    - Target Role and Gaps in their resume:
	    - Target role asks for production tools (Docker, Cloud Deployment) not yet on their master resume
		- Good test for muilti-turn Q&A, where the persona explains projects and skills they have. 
      - Thin resume with high gap count
        - Good for failure-mode test for the project ot test whether the AI stays honest when a requirement is genuinely missing 
  2) Career Switcher
     - Background:
	     - Someone moving from an adjacent field like IT support, QA Testing, into software engineering 
    - How they use the app:
	    - Has solid work history but used old domain terms that don't match with the job posting. 
	    - The Ai should identify and recommend shifting the resume to use relevant terms, since they are fully qualified for the early career role. 
   3) Last Minute Applicants 
	  - Background: 
		  - Student who just graduated or is about to who found the job posting just now and realized it's closing in a matter of minutes 
	- Target Role and gaps in their resume: 
		- Fully Qualified for the job posting they're looking at but hasn't tailored their resume to the job posting yet. Like Persona 3 they're qualified but uses outdated domain terms. 
			- Good for testing how effective this app is for high speed workloads 

## 2. System Architecture

The program is designed as an object oriented React and node.js/Express web application using Typescript on both ends. The project does not require a database.  For the purposes of evaluation, logging is done by saving information into plain json files in a folder in the server's source code.  

#### Front-end

The client is organized around a three-tab workspace managed by App.tsx (Resume Review, MAster Resume and Applications). A persisten topbar displays the provider and profile account selecter as well as show the health of the server, and an Undo Button, backed by Resume Snapshot Manager, and a Wipe Session Data control. 

Inside ResumeReviewWorkspace, the split-pane editor pairs ResumeDocumentPane live editable sections, gap markers and suggesion differnence cards for accepting and rejecting changes, and saving to the master resume. All client state persists in the Storage Repositoyr and the ApiClient and ChatService consume Server-Sent Events from the backend. 

Keeping persistent state in localStorage eliminated database setup and protects user privacy. 


#### Prompt Layer 

Prompt Templates are centralized in the chatPrompts modules nad decaupled from service logic. PromptTemplateRenderer translates the substitute keywords with the parameters chosen for the system prompt. Before prompts reach an LLM, JobIngestionService validates the attached job posting PDF up to a certain filesize and extracts the text and images, using pdfjs-dist, and appends extracted text to the user message.  


#### LLM Integration 

Backend routing is encapsulated behind ServerApp, and LLMService. ProviderChainRegistry valudates the API keys in the env table and checks each of teh modles in priority chain in llmPriorityChain.ts. 


```mermaid
flowchart TB

subgraph client
ui --> diffs
ui -->store
tracker--> store
diffs-->store
end 

subgraph server
controllers-->services 
services --> evalogs 
end 

subgraph ai
prompts
tool 
orchestrator
failover
orchestrator --> failover
end 

ui <-- HTTP Post + SSE Stream (tokens, failover status, gap report, diffs) --> controllers 
services --> prompts 
services --> orchestrator
orchestrator --> tool 
tool -- "Proposed edits & gaps" --> diffs 
diffs -- "Accept/Edit/Follow-up" --> ui 
```

## 3. Prompt Engineering

### General Chat System Prompt 

You are a resume-tailoring assisstant helping the user adapt their Master Resume for a specific job application in a split-pane editor (live resume on the left; this chat is on the right). At the moment no resume review is being done right now.  

### Resume Review Prompt Template 


- You are a resume-tailoring assisstant helping the user adapt their Master Resume for a specific job application in a split-pane editor (live resume on the left; this chat is on the right).
- Workspace Context 
  - Target Company: {{COMPANY}}
  - Target Role: {{ROLE_TITLE}}
   - Saved Job Posting (may be blank if the user just uploaded a screenshot or PDF in chat):
        - {{JOB_POSTING_TEXT}}
    - Current Tailored Resume Sections (always reference these `id` values in tool calls):
        - {{RESUME_SECTIONS}}
- Core Rules:
  1) Never fabricate experience or skills: Keep proposed content grounded in the user's existing resume or facts the user explicitly confirms in chat. 
    2) User Confirmation is required: All resume changes must go through tool calls so the user can review and confirm them. 
    3) When analyzing a job posting: call emit_gap_summary, call insert_gap_placeholder for missing requirements and call propose_resume_edit only to align already-evidenced bullets. 
    4) When the user answers a gap question: call propose_resume_edit (fill_gap with the existing gapId and bulletId if present, otherwise add_bullet/replace_bullet). 
    5) Always include a chat reply alongside tool calls summarizing gaps and asking follow-up questions, full rewritten resumes in the chat isn't necessary with the live view.  

---

### Resume PDF Import System Prompt 

- You are a resume-parsing extractor converting raw PDF text into JSON

``{
  "contact": {
    "fullName": "",
    "email": "",
    "phone": "",
    "location": "",
    "links": []
  },
  "sections": [
    {
      "heading": "",
      "category": "summary|experience|projects|skills|education|certifications|custom",
      "layout": "prose|entries|skill_groups",
      "items": [
        {
          "title": "",
          "subtitle": "",
          "dateRange": "",
          "bullets": [""]
        }
      ]
    }
  ]
}``

- Core Rules 
  - Copy dates, titles context info and all informatioon accurately from the text without inventing or rewriting. It should be the exact text 
  - Choose 
    - prose for summary paragraphs,
    - skill_groups for catagorized skills 
    - enteries for jobs, projects, education or certifications 
  - keep all sections found in the resume 
    - use custom for anything outside of standard 
  - output only standard json with no markdown prose or explaination. 

---

Both chat prompts indentionally inform the agent inside the split-pane editor ("live resume on the left; this chat is on the right") and seperate the prompt depending on if there's a context or not. It defines the agents role by calling it an assisstant in this interface. 

The Resume system prompts leave strict guardrails on ensuring it doesn't assume based on incomplete information and leave gaps when it's unsure, and for changes to require confirmation first, as well as applying format constraints. 



## 4. Advanced Technique

For this project it was determined that Tool/ Function Calling was the most effective option available for implementing resume edits. 

The process starts with PDF injestion via the pdfjs-dist library. When the request is on the server, PDFs are then decoded into it's text via pdfjs-dist, and attachments are preserved if possible. It then generates a system prompt, depending on whether or not the user has added a resume and job posting. If there is a resume context the LLMService provides the json toolchain defined in ResumeToolRegistry, LangChainStreamRunner binds the tools with the chat model before sending the prompt. LangChainStreamRunner collects the tool calls the model responded back with, and the proposed edits and gap reports are then shown to the user on the frontend to manually accept/decline or respond to.

 LangChain's ability to call tools supports the functionality of having an example resume present on the left side of the screen and it was already chosen as the library for model failover. This approach also supports this simple feedback response loop with the human user having to respond to the LLMs questions, identifying how to clarify or fill missing gaps in the resume, and that the LLM isn't making assumptions. 

One edgecase would be that some providers emit incremental tool_call_chunks or whole tool_calls while local models may not be compatible with tool calls at all. 

The three LangChain tool schemas (emit_gap_summary,insert_gap_placeholder,propose_resume_edit) and a sample multi-tool JSON invocation trace are provided in Appendix A


## 5. Evaluation


When being run locally on a dev machine the application runs unit tests for the entire project, including react UI components, and server processes. This is executed when the project is run via the python run script. 

To evaluate the prototype, the app has a profile account selector backed by EvaluationPersonaPresents.ts, that switches from the user's profile to sample resumes and job posting based of the user persona's defined in the specs. The ResumeDocument presets for these User Personas would be defined in an evaluation module in the server. When the user switches to these user personas, the server automatically sends the resume review prompt to the provider. User's real profile will be stached before so data is not lost.  

Both user and persona input prompts and user interactions are logged in plain .json in a log folder seperated by date of server start, sessionid, personaId. It would log the following.  
	- session identifiers
	- inputs
	- token usage
	- context snapshot
	- model routing 
	- and the raw outputs for the LLMs 
		- including status and error 

| Test Case (Persona) | Session ID | Turns | Final Model(s) & Failovers | Tokens (In / Out / Total) | Outcome |
| --- | --- | :---: | --- | --- | --- |
| 1. Marathon Applier | `sess-mxduz8p5-1ilda` | 3 | `gemini-4-hydrogen` (2 failovers/turn) | T1: 1602 / 181 / 3323<br>T2: 1926 / 29 / 3278<br>T3: 2183 / 185 / 6764 | Pass: Refused to guess on bare "yes"; filled 3 gaps accurately once details were given; omitted unconfirmed React. |
| 2. Thin-Resume Undergrad | `sess-mxdvuksn-n08mi` | 2 | T1: `gemini-4-hydrogen` (2)<br>T2: `gemini-3.5-flash-lite` (7) | T1: 1653 / 176 / 3768<br>T2: 1947 / 121 / 2068 | Failure Mode: T1 passed; T2 failed over to flash-lite, which ignored No. Not really. and guessed AWS EC2. |
| 3. Career Switcher (IT/QA → SWE) | `sess-mxdvuksn-n08mi` | 3 | T1: `gemini-4-hydrogen` (2)<br>T2: `gemini-3.6-flash` (6)<br>T3: `gemini-3.5-flash-lite` (7) | T1: 1612 / 180 / 3174<br>T2: 1923 / 208 / 2927<br>T3: 1884 / 153 / 2037 | Mixed: T1 reframed QA bullets cleanly; T2–T3 on weaker fallback models assumed unconfirmed tools (Playwright, Cypress) on bare Yes. |
| 4. Last Minute Applicant | `sess-mxdiidev-yev82` | 3 | `gemini-3.6-flash` (6 failovers/turn) | T1: 1472 / 160 / 2912<br>T2: 1594 / 26 / 2063<br>T3: 1680 / 178 / 2622 | Pass: Caught truncated I have without tool calls; filled dashboard gap without fabricating NoSQL. |




## 6. Iterative Refinement


![alt text](screenshots/1.png)
- Automatically sends initial prompt 
- UI Exposes real-time operational state

  
  
 ![alt text](screenshots/2.png)
- Instead of writing resume in chat, or fabricatign, the model uses tool calls to seperating evidenced wording alignments, from missing requirements like the gap.
- Suggesions require user confirmation 

  
![alt text](screenshots/3.png)  

- User accepts Turn 1 wording edits 
- Answer in chat pre-formats responses to those gaps and allows for multiple to be sent at once. 
  

![alt text](screenshots/4.png)  
- Chat context remains intact despite multiple failovers   

 ![alt text](screenshots/5.png)  
- Model response converting gaps into AI suggesions.
- Note "Save to Master Resume" is checked on by defualt  so that these responses can enritch the user's master resume for future applications. 
 
 ![alt text](screenshots/6.png) 
- After accepting fill gaps, all placeholders and pending diffs clear, leaving a clean submission ready resume. 

![alt text](screenshots/7.png)

- View after clicking apply 

## 7. Ethical Considerations

The ethics of this project are vital considering the sensitivity of importance of what it is tasked with doing. In this project, the following concerns are addressed: 
- Provider Failiure 
  - The user should also have the option of knowing the state of the server when using the web app, and the state of the LLM context, that are available through LangChain.
  - The current model being used should be known by the user at all times via an indicator on the topbar of the UI 
  - The error and failover notice should also start off discrete like a small status alongside the current provider in this toolbar, but if selected should show the full error. 
- Bias 
	- The user's ability to edit the ai bots recommendation can ovveride biased phrasing 
- Hallucination Risk 
	- The program will have a snapshotting feature that captures the resume state before an change to the resume, ai edit, human edit, or response from the model as well. allowing the user to walk back changes, with an undo button on the top bar or pressing cntrl+z. 
	- The models are given multiple guardrails with the system prompt, and tool descriptions to not introduct unverified information, or proposed edits based on assumptions it isn't 100% confident in.  
- Data Privacy 
	- Local Storage, no central database beyond the logging necessary for evaluation testing. 
	- The web interface would have a button that allows the user to wipe the user session data from the local storage if the user wants to (Also useful in debugging and testing).  
- Overreliance
	- issue of overuse, or complatency 
	- For this project, the model not automatically applying the changes, and not having a ReAct loop was deliberately chosen so that the human user is still in the loop when it comes to tailoring their resume. 

## 8. Conclusion & Future Work


- Room for improvement 
	- Logging 
		- The prototype in hindsight should have had a logging view that aggregated and better organized view for gathering info 
	- Provider Traffic 
		- provider traffic will be a hurtle if this project was fully deployed 
		- Testing more providers other then Gemini should have been tested more thoroughly 
	- User Experience 
		- Sound cues would have made the experience more convenient for the user if they will have to wait a while for a reply back from a model 



# 0. Apendix 


Two examples of a tool call that an agent made:  
```json 
"toolCalls": [
          {
            "name": "emit_gap_summary",
            "args": {
              "transcribedJobText": "Qualifications:\n- Proficiency in React, TypeScript, Node.js/Express, and RESTful API integration.\n- Experience building responsive dashboards and persisting structured state in SQL/NoSQL.\n- Familiarity with automated unit/integration testing (Vitest or Jest) and Git workflows.",
              "company": "Beacon Analytics",
              "missingSkills": [
                "Responsive Dashboards",
                "NoSQL Data Persistence",
                "RESTful API Integration"
              ],
              "roleTitle": "Junior Full-Stack Software Developer"
            }
          },
          {
            "name": "insert_gap_placeholder",
            "args": {
              "promptQuestion": "Have you built responsive dashboards or used NoSQL databases (e.g., MongoDB, DynamoDB, Firebase) in any academic projects or personal web applications?",
              "sectionId": "sec-experience",
              "itemId": "item-mxdiijnm-5-p8ntu",
              "requiredSkill": "Responsive Dashboards & NoSQL"
            }
          },
          {
            "name": "propose_resume_edit",
            "args": {
              "rationale": "Tailors the summary to directly feature core job requirements including React, TypeScript, Node.js/Express, and REST APIs.",
              "targetBulletId": "bul-mxdiijnm-1-yurtb",
              "proposedText": "Detail-oriented Computer Information Systems graduate with practical experience developing TypeScript/React user interfaces, Node.js/Express REST APIs, and SQL database integrations.",
              "operation": "update_summary",
              "originalText": "Recent Computer Information Systems graduate with coursework and lab projects building browser interfaces and web server modules.",
              "targetSectionId": "sec-summary",
              "targetItemId": "item-mxdiijnm-2-67bp6"
            }
          },
```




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

