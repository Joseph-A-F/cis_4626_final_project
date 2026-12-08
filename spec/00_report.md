# CIS 4626 Final Project Report (5–8 Pages Excluding Appendices)


## 1. Introduction

Recruiters are using more automated filters to focus human effort onto a number of applicants that they can manage. Tailoring resumes to job posting are increasingly seen as required to have luck in getting hired or at least seen. AI could, and has already been utilized for this tailoring, but there isn't software that provides a more interactive experience for tailoring resumes, that keeps humans in the loop. This project was developed to provide that experience. 

The application window is organized with the resume on the left and the chat window on the right. When setting up this profile, the program would allow for importing the user's master resume and that information would be saved in the user's local storage on their browser. The user would save a PDF or screenshot of the job posting webpage on LinkedIn or the employer's website and upload it to the chatbot prompt, or use a purpose built extension for this purpose. The chatbot would transcribe the screenshot or PDF and generate a dashboard for the job application that includes a job-specific resume directly copied from the master resume, including gaps where skills and experience required for the job application are missing from the master resume. The chatbot would then generate a summary of what is missing. After reviewing the chatbot's response, the user would iterate on the resume by responding to the chatbot's questions to fill in the blank spaces the chatbot left to denote missing skills and experience.  These refinements will be added back to the master resume (Note: not removing or replacing previous data).  After applying on the employer's website, the user would check off the job posting as applied on the web application, and it would be added to a table of pending job applications, tracking how long it's been since the user applied and the current stage. The Idea is to gradually accumulate material for tailored resumes for each job, so each job application makes the next one easier and easier. 

#### User Personas 

The following is the user personas for this project that will be used in evaluation of the effectiveness of this application. 

1) Marathon Applier 
   -  Background: 
       - New Grad/ Career Switcher with coursework/projects including personal projects but with some missing skills. 
       - Has familiarity in languages like Java, Python and C but doesn't have much familiarity in Javascript.
     - Target Role and Gaps in their resume:
       - They lack familiarity in full vibecoding, and only used it assisstively in a full editor. 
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

The program is designed as an object oriented standard react and node.js web application using typescript on both ends. The project does not require a database, and for the purposes of evaluation, logging is done by saving information into json files in a folder in the server's source code. 

The server itself is organized 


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


## 4. Advanced Technique




## 5. Evaluation

*(Include at least 3 test cases with diverse user profiles and requests, showing generated prompts, LLM outputs, and analysis of successes and failures.)*



## 6. Iterative Refinement

*(Demonstrate 2–3 rounds of user follow-up with screenshots and analysis of how context was maintained across turns.)*



## 7. Ethical Considerations



## 8. Conclusion & Future Work



