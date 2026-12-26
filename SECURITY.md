# Security

Please report a security problem privately: open the **Security** tab of this repository and choose **Report a
vulnerability**. Don't open a public issue for it.

BananaVinci is made to run on your own computer. By default only that computer can reach it, and it refuses requests that
come from other web pages. It has no accounts or passwords. If you set `BANANA_HOST=0.0.0.0`, everyone on your network can
read and change your projects.

A project file, picture or video that makes BananaVinci read or write files outside its workspace folder is a security
problem, and so is a way for another web page to control the editor.
