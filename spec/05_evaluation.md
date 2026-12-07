

- When being run locally on a dev machine the application should run unit tests for the entire project, including react UI components, and server processes. 
- The app should have a templating feature, that switches from the user's profile to sample resumes and job posting based of the user persona's defined in the specs. It should appear on the top right hand of the website like a account selector.  
- The ResumeDocument presets for these User Personas would be defined in an evaluation module in the server. When the user switches to these user personas, the server automatically sends the resume review prompt to the provider. User's real profile will be stached before so data is not lost.  
- Both user and persona input prompts and user interactions are logged in plain .json in a log folder seperated by date of server start, sessionid, personaId. It would log the following.  
	- session identifiers
	- inputs
	- token usage
	- context snapshot
	- model routing 
	- and the raw outputs for the LLMs 
		- including status and error 
