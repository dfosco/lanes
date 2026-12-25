// Local dependencies and repository npm ci runs must leave user settings alone.
if (process.env.npm_config_global === 'true') {
  const {skillsCommand}=await import('../src/v4/skills.js')
  const result=await skillsCommand(['install'])
  console.log('Installed '+result.installed.length+' Lanes skills in '+result.root)
}
