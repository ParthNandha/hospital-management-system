@echo off
title CareConnect HMS
cd /d %~dp0
echo Starting API (5000) and panels: Patient 3000, Super Admin 3001, Hospital Admin 3002, Doctor 3003, Staff 3004
npm start
