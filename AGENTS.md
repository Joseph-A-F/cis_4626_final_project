# CIS 4626 Final Project 

## Resume Builder 

### Initial Proposal 
   
I propose a web-based job search and application planner and tracker.

The user would be presented with a table for tracking job applications and a chatbot window. When signing up for this application, the user would keep their master resume and necessary information. The user would save a PDF or screenshot of the job posting webpage on LinkedIn or the employer's website and upload it to the chatbot prompt. The chatbot would transcribe the screenshot or PDF and generate a dashboard for the job application that includes a job-specific resume directly copied from the master resume, including gaps where skills and experience required for the job application are missing from the master resume. The chatbot would then generate a summary of what is missing. After reviewing the chatbot's response, the user would iterate on the resume by responding to the chatbot's questions to fill in the blank spaces the chatbot left to denote missing skills and experience.

After applying on the employer's website, the user would check off the job posting as applied on the web application, and it would be added to a table of pending job applications, tracking how long it's been since the user applied and the current stage.

### Techincal Requirements 

- The project should be build in such a way where the front-end and back-end can run independently and be tested independently 
- The project should be able to be deployed locally, on a server, and an electron app
- The API should attempt one AI provider then switch to the other if they fail, untill a provider responds


### Steps 

- [x] Setting up a solid foundation for the project: frontend (Vite + React + TS) and backend (Node.js + Express + TS) with OOP patterns, independent execution/testing, and run.py runner
- [x] Implement AI provider failover architecture (Chain of Responsibility / Strategy pattern) with client chatbot, streaming SSE feed, dynamic brand coloring, server error logging, and runtime mock fallback
- [ ] Implement master resume management and job application tracker features 

