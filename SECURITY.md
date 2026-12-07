# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's private vulnerability reporting:
open the repository's **Security** tab and choose **Report a vulnerability**, or go to
<https://github.com/DanteDeBraso/jarvis-web/security/advisories/new>.

Do not open a public issue or pull request for a vulnerability.

A useful report says what is affected, how to reproduce it, and what an attacker could do with it.
Do not include real passwords, API keys, session tokens or machine tokens; use test accounts and
placeholder keys.

We will acknowledge the report, keep you informed while we work on a fix, and credit you in the
advisory unless you prefer otherwise.

## Scope

This repository covers the browser client: key derivation, vault encryption, how credentials are
held and sent, the tool and confirmation flow, and the deployment examples. Vulnerabilities in
Jarvis Cloud itself or in OpenAI's services belong to those projects.

## Supported versions

Fixes are made on the `main` branch. Deployments should track the latest release or `main`.
