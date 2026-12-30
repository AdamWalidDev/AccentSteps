using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDailyPracticeActivity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DailyPracticeActivities",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    PracticeDate = table.Column<DateOnly>(type: "date", nullable: false),
                    RecordingStarts = table.Column<int>(type: "integer", nullable: false),
                    Retakes = table.Column<int>(type: "integer", nullable: false),
                    ComparisonPlays = table.Column<int>(type: "integer", nullable: false),
                    ExamplePlays = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailyPracticeActivities", x => new { x.UserId, x.PracticeDate });
                    table.ForeignKey(
                        name: "FK_DailyPracticeActivities_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DailyPracticeActivities_PracticeDate",
                table: "DailyPracticeActivities",
                column: "PracticeDate");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DailyPracticeActivities");
        }
    }
}
