# Mausam Thali | A winter plan that explains what changed

## Problem

A household in Pune might wake up to a cold morning, change a shopping budget or celebrate a festival. A static weekly menu cannot explain what should change when just one of those things happens.

## What we built

Mausam Thali combines a fictional report review, 28 meal slots, indoor and outdoor activities, a trilingual grocery list and a clinician guide. The user can see the cost and reason behind a swap. Simulated smog can move a workout indoors while leaving all 28 meals alone. Festival Mode lets a person choose a traditional snack within the demo rules.

A deterministic check pauses personalised meals and movement for extreme sample results. The assistant handles a narrow set of planner tasks. Medication and diagnosis questions get fixed responses. The visible log makes it possible to demonstrate the decision without storing the question.

## Engineering and disclosure

The React and Vite client works offline. The optional SAM architecture uses API Gateway, Lambda, DynamoDB and EventBridge. The planner runs from the same JavaScript source locally and in the Lambda package. The Bedrock Converse adapter can request a tool selection for a preclassified intent. The app validates the choice and displays local text. The model never chooses dishes or safety thresholds.

ChatGPT and Codex assisted with implementation, testing and documentation. The local walkthrough uses simulated weather, estimated grocery prices and template answers. The planning API (weather and planning) is deployed in ap-south-1; its observed live answer came from the rules fallback, so no real model output is claimed. The main app stack is deployed with Cognito sign-in settings; a full sign-up, the cloud assistant and cloud report processing have not been verified. Before submitting, add only the cloud resources and model calls actually demonstrated, along with the repository, hosted site and video links.

Weather credits go to Open-Meteo and CAMS. The optional wholesale adapter targets Agmarknet through OGD India. See README.md for attribution and licence links. The catalogue and prices are illustrative unless explicitly sourced. Sample clinics and reports are fictional. Food and fitness guidance, not medical advice.
