-- CreateIndex
CREATE UNIQUE INDEX "Project_userId_repoOwner_name_key" ON "Project"("userId", "repoOwner", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Usage_userId_model_key" ON "Usage"("userId", "model");
