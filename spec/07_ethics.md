# Ethical Considerations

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
	- It does not potentially stop someone from being complacent but this project does as much as it could to ensure the user can be as attentive as possible. 
