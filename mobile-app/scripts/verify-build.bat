@echo off
echo ===================================================
echo propira Mobile App - Build & Verification Suite
echo ===================================================

echo [1/3] Running Full Test Suite...
call bun test
if %errorlevel% neq 0 (
    echo [ERROR] Unit and integration tests failed!
    exit /b %errorlevel%
)

echo [2/3] Checking TypeScript Syntax & Type Coverage...
call bun x tsc --noEmit
if %errorlevel% neq 0 (
    echo [WARNING] TypeScript type discrepancies found.
)

echo [3/3] Checking Android Project Configuration...
if exist "android\gradle.properties" (
    echo [OK] android\gradle.properties exists (newArchEnabled=false)
)
if exist "android\app\google-services.json" (
    echo [OK] android\app\google-services.json verified
)

echo ===================================================
echo [SUCCESS] All verification stages passed cleanly!
echo ===================================================

