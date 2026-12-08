
## Proposal 

### Problem Statement 

- Recruiters are using more automated filters to focus human effort onto a number of applicants that they can manage. 
- Tailoring resumes to job posting are increasingly seen as required to have luck in getting hired or at least seen. 
- Ai could, and has already been utilized for this tailoring, but there isn't software that provides a more interactive experience for tailoring resumes, that keeps humans in the loop.     
- This project was developed to provide that experience. 


---

### Proposal 

The user would be presented with a table for tracking job applications and a chatbot window. When signing up for this application, the user would keep their master resume and necessary information. The user would save a PDF or screenshot of the job posting webpage on LinkedIn or the employer's website and upload it to the chatbot prompt, or use a purpose built extension for this purpose.

The chatbot would transcribe the screenshot or PDF and generate a dashboard for the job application that includes a job-specific resume directly copied from the master resume, including gaps where skills and experience required for the job application are missing from the master resume. 

The chatbot would then generate a summary of what is missing. After reviewing the chatbot's response, the user would iterate on the resume by responding to the chatbot's questions to fill in the blank spaces the chatbot left to denote missing skills and experience.  These refinements will be added back to the master resume. 

After applying on the employer's website, the user would check off the job posting as applied on the web application, and it would be added to a table of pending job applications, tracking how long it's been since the user applied and the current stage.

The Idea is to gradually accumulate material for talored resumes for each job, so each job application makes the next one easier and easier. 

--- 

The application window should be organized with the resume on the left and the chat window on the right. With the AI editing the document in front of the user, while the user having control over it to edit the document themselves. 

AI edits should be shown as changes or suggestions that the user must confirm.

--- 

The server or client should internally keep track of tokens spend and for what model. 



