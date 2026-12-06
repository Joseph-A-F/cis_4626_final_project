- The program is designed in an object oriented standard react and node.js web application using typescript on both ends. 
- Ideally the user's config and cached files should be entirely on the browser's localstorage and not require the application to use a database. 

- Client 
  - Split-pane UI 
  - local storage persistence 
    - StorageRepository
  - SSE via Api Client 
    - use chat stream 
  - confirmable diff application 

- Server 
  - Each major system or function of the server is subdivided into Services 
  - Base Service

- Prompts 
  - Prompts are defined in Typescript strings that are then fed through a PromptRenderer that replaces the variable or keywords with the actual user state.  


- LangChain is used in the server to call model providers. This is to simplify calling APIs for different models, and to implement a failover behavior where the project attempts to send a prompt to a model, and if the model fails to respond, or returns a Busy Error code, it moves on to another option. This behavior is clearly presented to the user on the front-end 
  - Priority goes to Gemini models currently available but then would failover to Claude, OpenAI, Ollama and eventually a mock model that simulates a model response.   


- End to end testing should be added to a 
- For speed of development a python script was implemented that automates executing unit tests and spinning up the server and client .