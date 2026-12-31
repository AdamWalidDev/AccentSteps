using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class ExtendPracticeCounters : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ComparisonsAvailable",
                table: "DailyPracticeActivities",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "CompletedRecordings",
                table: "DailyPracticeActivities",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "GuidedRetakes",
                table: "DailyPracticeActivities",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "LocalRetakes",
                table: "DailyPracticeActivities",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PronunciationChecks",
                table: "DailyPracticeActivities",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ComparisonsAvailable",
                table: "DailyPracticeActivities");

            migrationBuilder.DropColumn(
                name: "CompletedRecordings",
                table: "DailyPracticeActivities");

            migrationBuilder.DropColumn(
                name: "GuidedRetakes",
                table: "DailyPracticeActivities");

            migrationBuilder.DropColumn(
                name: "LocalRetakes",
                table: "DailyPracticeActivities");

            migrationBuilder.DropColumn(
                name: "PronunciationChecks",
                table: "DailyPracticeActivities");
        }
    }
}
