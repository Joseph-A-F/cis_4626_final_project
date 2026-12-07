# Ethical Considerations

- User having control over the editing decisions of the AI 
  - And control over the changes to their resume 

- The user should also have the option of knowing the state of the server when using the web app, and the state of the LLM context, that are available through LangChain.
- The current model being used should be known by the user at all times via an indicator on the topbar of the UI 

- The error and failover notice should also start off discrete like a small status alongside the current provider in this toolbar, but if selected should show the full error. 

- Bias 
	- The user's ability to edit the ai bots recommendation can ovveride biased phrasing 
- Hallucination Risk 
  - The program will have a snapshotting feature that captures the resume state before an ai edit allowing the user to walk back changes, with an undo button on the top bar or pressing cntrl+z. 
- Data Privacy 
  - Local Storage, no central database beyond the logging necessary for evaluation testing. 
- Overreliance 
  - issue of overuse, or complatency 
  - There is undoubtadly a risk when it comes to 
